-- 010 · Clientes y pedidos
-- Los pedidos públicos entran SOLO por la función create_order, que ejecuta el
-- servidor de Next.js (service_role) después de validar y comprobar el horario.
-- create_order recalcula precios desde la base de datos: nunca confía en el navegador.

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  user_id uuid references public.profiles (id) on delete set null,
  full_name text not null,
  phone text not null,          -- solo dígitos
  email text,
  address text,
  customer_type text not null default 'retail' check (customer_type in ('retail', 'wholesale')),
  -- Preparado para facturación fiscal futura (NCF / e-CF).
  rnc text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index customers_phone_idx on public.customers (branch_id, phone);
create index customers_user_idx on public.customers (user_id);

create sequence public.order_number_seq;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique
    default 'L7-' || lpad(nextval('public.order_number_seq')::text, 6, '0'),
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  customer_id uuid references public.customers (id),
  user_id uuid references public.profiles (id) on delete set null,
  channel text not null default 'web' check (channel in ('web', 'pos', 'whatsapp')),
  kind text not null default 'retail' check (kind in ('retail', 'wholesale')),
  status text not null default 'new'
    check (status in ('new', 'confirmed', 'preparing', 'ready', 'delivered', 'cancelled')),
  customer_name text not null,
  customer_phone text not null,
  delivery_method text not null check (delivery_method in ('pickup', 'delivery')),
  delivery_zone text,
  delivery_address text,
  notes text,
  currency_code text not null default 'DOP',
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  discount_total numeric(12, 2) not null default 0 check (discount_total >= 0),
  shipping_cost numeric(12, 2) not null default 0 check (shipping_cost >= 0),
  total numeric(12, 2) not null check (total >= 0),
  scheduled boolean not null default false,
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index orders_status_idx on public.orders (branch_id, status, created_at desc);
create index orders_created_idx on public.orders (created_at desc);
create index orders_customer_idx on public.orders (customer_id);
create index orders_user_idx on public.orders (user_id);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id),
  product_name text not null,
  variant_label text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index order_items_order_idx on public.order_items (order_id);
create index order_items_variant_idx on public.order_items (variant_id);

-- Historial de estados de cada pedido.
create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  status text not null,
  actor_id uuid,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index order_events_order_idx on public.order_events (order_id, created_at);

create trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();
create trigger orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();
create trigger order_items_updated_at before update on public.order_items
  for each row execute function public.set_updated_at();

create trigger orders_no_delete before delete on public.orders
  for each row execute function public.prevent_delete();

-- El personal solo cambia estado y notas; los montos y datos del cliente
-- quedan como se recibieron.
create or replace function public.guard_order_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and (
    new.number is distinct from old.number
    or new.subtotal is distinct from old.subtotal
    or new.total is distinct from old.total
    or new.shipping_cost is distinct from old.shipping_cost
    or new.discount_total is distinct from old.discount_total
    or new.customer_id is distinct from old.customer_id
    or new.created_at is distinct from old.created_at
  ) then
    raise exception 'Solo se puede cambiar el estado o las notas del pedido' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    insert into public.order_events (order_id, status, actor_id)
    values (new.id, new.status, auth.uid());
  end if;
  return new;
end;
$$;

create trigger orders_guard before update on public.orders
  for each row execute function public.guard_order_update();

-- Crea un pedido web. Entrada:
-- {
--   "customer": { "name": "...", "phone": "8090000000", "email": null },
--   "delivery": { "method": "pickup" | "delivery", "zone": "...", "address": "..." },
--   "notes": "...",
--   "items": [ { "variant_id": "uuid", "quantity": 2 } ],
--   "ip_hash": "...", "user_id": "uuid" | null, "scheduled": false
-- }
create or replace function public.create_order(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.store_settings;
  v_name text := btrim(coalesce(p_payload #>> '{customer,name}', ''));
  v_phone text := regexp_replace(coalesce(p_payload #>> '{customer,phone}', ''), '[^0-9]', '', 'g');
  v_email text := nullif(btrim(coalesce(p_payload #>> '{customer,email}', '')), '');
  v_method text := p_payload #>> '{delivery,method}';
  v_zone text := nullif(btrim(coalesce(p_payload #>> '{delivery,zone}', '')), '');
  v_address text := nullif(btrim(coalesce(p_payload #>> '{delivery,address}', '')), '');
  v_notes text := nullif(btrim(coalesce(p_payload ->> 'notes', '')), '');
  v_ip_hash text := nullif(p_payload ->> 'ip_hash', '');
  v_user_id uuid := nullif(p_payload ->> 'user_id', '')::uuid;
  v_scheduled boolean := coalesce((p_payload ->> 'scheduled')::boolean, false);
  v_branch uuid := public.default_branch_id();
  v_customer_id uuid;
  v_order public.orders;
  v_subtotal numeric(12, 2) := 0;
  v_shipping numeric(12, 2) := 0;
  v_item_count integer;
  v_found_count integer;
  v_zone_cost numeric;
  v_items jsonb;
begin
  select * into v_settings from public.store_settings where id = 1;

  -- Validación ----------------------------------------------------------------
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if char_length(v_phone) < 7 or char_length(v_phone) > 15 then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'invalid_notes' using errcode = '22023';
  end if;
  if v_method = 'pickup' then
    if not v_settings.pickup_enabled then
      raise exception 'pickup_disabled' using errcode = '22023';
    end if;
    v_zone := null;
    v_address := null;
  elsif v_method = 'delivery' then
    if not v_settings.delivery_enabled then
      raise exception 'delivery_disabled' using errcode = '22023';
    end if;
    if v_address is null or char_length(v_address) > 300 then
      raise exception 'invalid_address' using errcode = '22023';
    end if;
  else
    raise exception 'invalid_delivery_method' using errcode = '22023';
  end if;
  if v_scheduled and not v_settings.allow_scheduled_orders then
    raise exception 'scheduled_not_allowed' using errcode = '22023';
  end if;

  if jsonb_typeof(p_payload -> 'items') <> 'array' then
    raise exception 'invalid_items' using errcode = '22023';
  end if;

  -- Agrupa líneas repetidas y valida cantidades.
  drop table if exists _req, _lines;
  create temporary table _req on commit drop as
  select (e ->> 'variant_id')::uuid as variant_id,
         sum((e ->> 'quantity')::integer) as quantity
  from jsonb_array_elements(p_payload -> 'items') e
  group by 1;

  select count(*) into v_item_count from _req;
  if v_item_count = 0 or v_item_count > 50
     or exists (select 1 from _req where quantity is null or quantity < 1 or quantity > 999) then
    raise exception 'invalid_items' using errcode = '22023';
  end if;

  -- Límite de intentos: 5 pedidos cada 10 minutos por IP y por teléfono.
  if v_ip_hash is not null and not public.hit_rate_limit('order:ip:' || v_ip_hash, 5, 600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if not public.hit_rate_limit('order:phone:' || v_phone, 5, 600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  -- Precios desde la base de datos, solo de productos y variantes activos.
  create temporary table _lines on commit drop as
  select r.variant_id,
         p.id as product_id,
         p.name as product_name,
         case when pv.kind = 'decant' then 'Decant ' else '' end
           || trim_scale(pv.size_ml)::text || ' ml' as variant_label,
         r.quantity,
         pv.retail_price as unit_price,
         round(pv.retail_price * r.quantity, 2) as line_total
  from _req r
  join public.product_variants pv on pv.id = r.variant_id and pv.active
  join public.products p on p.id = pv.product_id and p.active;

  select count(*) into v_found_count from _lines;
  if v_found_count <> v_item_count then
    raise exception 'unavailable_items' using errcode = '22023';
  end if;

  select coalesce(sum(line_total), 0) into v_subtotal from _lines;

  -- Envío según zona configurada.
  if v_method = 'delivery' then
    if jsonb_array_length(v_settings.shipping_zones) > 0 then
      select (z ->> 'cost')::numeric into v_zone_cost
      from jsonb_array_elements(v_settings.shipping_zones) z
      where z ->> 'name' = v_zone;
      if v_zone_cost is null then
        raise exception 'invalid_zone' using errcode = '22023';
      end if;
      v_shipping := v_zone_cost;
    end if;
    if v_settings.free_shipping_over is not null and v_subtotal >= v_settings.free_shipping_over then
      v_shipping := 0;
    end if;
  end if;

  -- Cliente: reutiliza por teléfono dentro de la sucursal.
  select id into v_customer_id
  from public.customers
  where branch_id = v_branch and phone = v_phone
  order by created_at
  limit 1;

  if v_customer_id is null then
    insert into public.customers (branch_id, user_id, full_name, phone, email, address)
    values (v_branch, v_user_id, v_name, v_phone, v_email, v_address)
    returning id into v_customer_id;
  else
    update public.customers
    set full_name = v_name,
        email = coalesce(v_email, email),
        address = coalesce(v_address, address),
        user_id = coalesce(user_id, v_user_id)
    where id = v_customer_id;
  end if;

  insert into public.orders (
    branch_id, customer_id, user_id, channel, kind, status,
    customer_name, customer_phone, delivery_method, delivery_zone, delivery_address,
    notes, currency_code, subtotal, shipping_cost, total, scheduled, ip_hash
  ) values (
    v_branch, v_customer_id, v_user_id, 'web', 'retail', 'new',
    v_name, v_phone, v_method, v_zone, v_address,
    v_notes, v_settings.currency_code, v_subtotal, v_shipping, v_subtotal + v_shipping,
    v_scheduled, v_ip_hash
  )
  returning * into v_order;

  insert into public.order_items (order_id, variant_id, product_name, variant_label, quantity, unit_price, line_total)
  select v_order.id, variant_id, product_name, variant_label, quantity, unit_price, line_total
  from _lines;

  insert into public.order_events (order_id, status, actor_id) values (v_order.id, 'new', v_user_id);

  update public.products p
  set sold_count = p.sold_count + s.qty
  from (select product_id, sum(quantity) as qty from _lines group by product_id) s
  where p.id = s.product_id;

  select jsonb_agg(jsonb_build_object(
           'product_name', product_name,
           'variant_label', variant_label,
           'quantity', quantity,
           'unit_price', unit_price,
           'line_total', line_total
         ) order by product_name, variant_label)
  into v_items
  from _lines;

  return jsonb_build_object(
    'id', v_order.id,
    'number', v_order.number,
    'customer_name', v_order.customer_name,
    'customer_phone', v_order.customer_phone,
    'delivery_method', v_order.delivery_method,
    'delivery_zone', v_order.delivery_zone,
    'delivery_address', v_order.delivery_address,
    'notes', v_order.notes,
    'subtotal', v_order.subtotal,
    'shipping_cost', v_order.shipping_cost,
    'total', v_order.total,
    'currency_symbol', v_settings.currency_symbol,
    'whatsapp_number', v_settings.whatsapp_number,
    'items', v_items
  );
end;
$$;

-- Pedidos nuevos en vivo para el panel (Realtime respeta RLS).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders;
  end if;
end;
$$;
