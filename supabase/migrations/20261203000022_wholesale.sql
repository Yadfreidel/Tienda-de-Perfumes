-- 022 · Mayoreo: cuentas con aprobación, pedidos por escala, crédito y cuentas por cobrar.
--
--   * Un cliente con cuenta solicita ser mayorista; quien tiene gestionar_clientes
--     aprueba (le da el rol 'wholesale' y lo marca en customers) o rechaza.
--   * La escala de precio se elige por la CANTIDAD TOTAL de unidades del pedido
--     o del ticket (mezcla de productos), tanto en la tienda como en el POS.
--   * Pedido mayorista web: solo mayoristas aprobados (o todos si el dueño hace
--     público el mayoreo) y con la cantidad mínima configurada.
--   * Crédito: límite y plazo por cliente. Vencimiento en cada factura a crédito.
--     Cuentas por cobrar con antigüedad de saldos y abonos por cliente.

-- Permiso nuevo -----------------------------------------------------------------------
insert into public.permissions (code, name)
values ('gestionar_clientes', 'Aprobar mayoristas y fijar crédito de clientes')
on conflict do nothing;
insert into public.role_permissions (role_code, permission_code)
values ('admin', 'gestionar_clientes')
on conflict do nothing;

-- Condiciones de crédito por cliente ----------------------------------------------------
alter table public.customers
  add column business_name text,
  -- null = sin tope; 0 = sin crédito.
  add column credit_limit numeric(12, 2) check (credit_limit is null or credit_limit >= 0),
  add column credit_days integer not null default 30 check (credit_days between 0 and 365);

create index customers_type_idx on public.customers (customer_type);

alter table public.invoices add column due_date date;
create index invoices_due_idx on public.invoices (customer_id, due_date) where balance > 0 and status = 'issued';

-- Solo quien gestiona clientes cambia tipo, límite o plazo (el cajero puede crear
-- clientes de detalle desde el POS, pero no darles crédito ni mayoreo).
create or replace function public.guard_customer_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or public.has_permission('gestionar_clientes') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.customer_type <> 'retail' or new.credit_limit is not null or new.credit_days <> 30 then
      raise exception 'Solo un administrador puede dar crédito o mayoreo a un cliente' using errcode = '42501';
    end if;
  elsif new.customer_type is distinct from old.customer_type
     or new.credit_limit is distinct from old.credit_limit
     or new.credit_days is distinct from old.credit_days then
    raise exception 'Solo un administrador puede dar crédito o mayoreo a un cliente' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger customers_guard_terms before insert or update on public.customers
  for each row execute function public.guard_customer_terms();

create trigger audit_customers_terms after update on public.customers
  for each row
  when (old.customer_type is distinct from new.customer_type
        or old.credit_limit is distinct from new.credit_limit
        or old.credit_days is distinct from new.credit_days
        or old.active is distinct from new.active)
  execute function public.audit_trigger();

-- ¿El usuario compra al por mayor? (mayorista aprobado activo, o personal interno)
create or replace function private.user_is_wholesale(p_user uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_user is not null and (
    exists (
      select 1 from public.user_roles ur
      join public.profiles p on p.id = ur.user_id
      where ur.user_id = p_user and ur.role_code = 'wholesale' and p.active
    )
    or public.user_level(p_user) >= 30
  );
$$;

-- Solicitudes de cuenta mayorista -----------------------------------------------------------
create table public.wholesale_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  business_name text not null check (char_length(business_name) between 2 and 120),
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  phone text not null check (phone ~ '^[0-9]{7,15}$'),
  rnc text check (rnc is null or char_length(rnc) <= 20),
  city text check (city is null or char_length(city) <= 80),
  business_type text not null check (business_type in ('tienda', 'revendedor', 'online', 'salon', 'otro')),
  monthly_volume text check (monthly_volume is null or char_length(monthly_volume) <= 40),
  message text check (message is null or char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 300),
  customer_id uuid references public.customers (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index wholesale_applications_one_pending on public.wholesale_applications (user_id) where status = 'pending';
create index wholesale_applications_status_idx on public.wholesale_applications (status, created_at desc);

create trigger wholesale_applications_updated_at before update on public.wholesale_applications
  for each row execute function public.set_updated_at();
create trigger wholesale_applications_no_delete before delete on public.wholesale_applications
  for each row execute function public.prevent_delete();
create trigger audit_wholesale_applications after update on public.wholesale_applications
  for each row execute function public.audit_trigger();

alter table public.wholesale_applications enable row level security;
revoke all on public.wholesale_applications from anon, authenticated;
grant select on public.wholesale_applications to authenticated;
create policy wholesale_applications_read on public.wholesale_applications for select to authenticated
  using (user_id = auth.uid() or public.has_permission('gestionar_clientes'));

-- Solicitar cuenta mayorista (usuario con sesión). Límite: 3 intentos por día.
create or replace function public.apply_wholesale(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_phone text := regexp_replace(coalesce(p_payload ->> 'phone', ''), '[^0-9]', '', 'g');
  v_type text := coalesce(nullif(p_payload ->> 'business_type', ''), 'otro');
begin
  if v_uid is null then
    raise exception 'Inicia sesión para solicitar una cuenta mayorista' using errcode = '42501';
  end if;
  if private.user_is_wholesale(v_uid) then
    raise exception 'Tu cuenta ya es mayorista' using errcode = '22023';
  end if;
  if exists (select 1 from public.wholesale_applications where user_id = v_uid and status = 'pending') then
    raise exception 'Ya tienes una solicitud en revisión' using errcode = '22023';
  end if;
  if not public.hit_rate_limit('wholesale:' || v_uid::text, 3, 86400) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if v_type not in ('tienda', 'revendedor', 'online', 'salon', 'otro') then
    raise exception 'Tipo de negocio inválido' using errcode = '22023';
  end if;

  insert into public.wholesale_applications (
    user_id, business_name, contact_name, phone, rnc, city, business_type, monthly_volume, message
  ) values (
    v_uid,
    btrim(coalesce(p_payload ->> 'business_name', '')),
    btrim(coalesce(p_payload ->> 'contact_name', '')),
    v_phone,
    nullif(btrim(coalesce(p_payload ->> 'rnc', '')), ''),
    nullif(btrim(coalesce(p_payload ->> 'city', '')), ''),
    v_type,
    nullif(btrim(coalesce(p_payload ->> 'monthly_volume', '')), ''),
    nullif(btrim(coalesce(p_payload ->> 'message', '')), '')
  )
  returning id into v_id;
  return v_id;
exception
  when check_violation then
    raise exception 'Revisa los datos de la solicitud' using errcode = '22023';
end;
$$;

-- Marca o desmarca a un cliente como mayorista (y su usuario, si tiene cuenta).
create or replace function private.set_wholesale(p_customer uuid, p_wholesale boolean)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid;
begin
  update public.customers
  set customer_type = case when p_wholesale then 'wholesale' else 'retail' end
  where id = p_customer
  returning user_id into v_user;
  if v_user is null then
    return;
  end if;
  if p_wholesale then
    insert into public.user_roles (user_id, role_code) values (v_user, 'wholesale') on conflict do nothing;
  else
    delete from public.user_roles where user_id = v_user and role_code = 'wholesale';
  end if;
end;
$$;

-- Aprobar o rechazar una solicitud.
create or replace function public.review_wholesale_application(
  p_id uuid,
  p_approve boolean,
  p_note text default null,
  p_credit_limit numeric default null,
  p_credit_days integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.wholesale_applications;
  v_customer uuid;
  v_branch uuid := public.default_branch_id();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform private.require('gestionar_clientes');
  select * into v_app from public.wholesale_applications where id = p_id for update;
  if v_app.id is null then
    raise exception 'Solicitud no encontrada' using errcode = '22023';
  end if;
  if v_app.status <> 'pending' then
    raise exception 'La solicitud ya fue revisada' using errcode = '22023';
  end if;
  if p_credit_limit is not null and p_credit_limit < 0 or p_credit_days not between 0 and 365 then
    raise exception 'Condiciones de crédito inválidas' using errcode = '22023';
  end if;

  if p_approve then
    -- El cliente de esa cuenta (por usuario, luego por teléfono) o uno nuevo.
    select id into v_customer from public.customers
    where branch_id = v_branch and (user_id = v_app.user_id or phone = v_app.phone)
    order by (user_id = v_app.user_id) desc nulls last, created_at
    limit 1;
    if v_customer is null then
      insert into public.customers (branch_id, user_id, full_name, business_name, phone, rnc, address)
      values (v_branch, v_app.user_id, v_app.business_name, v_app.business_name, v_app.phone, v_app.rnc, v_app.city)
      returning id into v_customer;
    end if;
    update public.customers
    set user_id = coalesce(user_id, v_app.user_id),
        business_name = v_app.business_name,
        full_name = v_app.business_name,
        rnc = coalesce(v_app.rnc, rnc),
        credit_limit = p_credit_limit,
        credit_days = p_credit_days,
        active = true
    where id = v_customer;
    perform private.set_wholesale(v_customer, true);
  end if;

  update public.wholesale_applications
  set status = case when p_approve then 'approved' else 'rejected' end,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_note = v_note,
      customer_id = v_customer
  where id = p_id;

  return jsonb_build_object(
    'status', case when p_approve then 'approved' else 'rejected' end,
    'customer_id', v_customer,
    'phone', v_app.phone,
    'contact_name', v_app.contact_name,
    'business_name', v_app.business_name
  );
end;
$$;

-- Cambiar el tipo de un cliente desde su ficha.
create or replace function public.set_customer_wholesale(p_customer uuid, p_wholesale boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require('gestionar_clientes');
  if not exists (select 1 from public.customers where id = p_customer) then
    raise exception 'Cliente no encontrado' using errcode = '22023';
  end if;
  perform private.set_wholesale(p_customer, p_wholesale);
end;
$$;

-- Abono a la cuenta de un cliente: se aplica a sus facturas más viejas primero.
create or replace function public.add_customer_payment(
  p_customer uuid,
  p_method text,
  p_amount numeric,
  p_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session uuid;
  v_left numeric := round(p_amount, 2);
  v_take numeric;
  v_inv record;
  v_applied jsonb := '[]'::jsonb;
  v_total_balance numeric;
begin
  perform private.require('usar_pos');
  v_session := private.open_session_of(auth.uid(), public.default_branch_id());
  if v_session is null then
    raise exception 'Abre la caja antes de cobrar' using errcode = '22023';
  end if;
  if p_method not in ('cash', 'transfer', 'card') then
    raise exception 'Método de pago inválido' using errcode = '22023';
  end if;
  perform 1 from public.customers where id = p_customer for update;
  select coalesce(sum(balance), 0) into v_total_balance
  from public.invoices where customer_id = p_customer and status = 'issued' and balance > 0;
  if v_left is null or v_left <= 0 or v_left > v_total_balance then
    raise exception 'El abono debe ser mayor que cero y no pasar del saldo (%)', v_total_balance using errcode = '22023';
  end if;

  for v_inv in
    select id, code, balance, branch_id from public.invoices
    where customer_id = p_customer and status = 'issued' and balance > 0
    order by due_date nulls last, created_at
    for update
  loop
    exit when v_left <= 0;
    v_take := least(v_inv.balance, v_left);
    insert into public.payments (invoice_id, branch_id, cash_session_id, method, amount, reference, received_by)
    values (v_inv.id, v_inv.branch_id, v_session, p_method, v_take,
            nullif(left(btrim(coalesce(p_reference, '')), 80), ''), auth.uid());
    update public.invoices set paid_total = paid_total + v_take, balance = balance - v_take where id = v_inv.id;
    v_applied := v_applied || jsonb_build_object('invoice_id', v_inv.id, 'code', v_inv.code, 'amount', v_take);
    v_left := v_left - v_take;
  end loop;

  return jsonb_build_object('applied', v_applied, 'balance', v_total_balance - round(p_amount, 2));
end;
$$;

-- Cuentas por cobrar por cliente, con antigüedad de saldos (días desde el vencimiento).
-- security_invoker: cada quien ve lo que RLS le deja ver de facturas y clientes
-- (el personal, todo; el cliente con cuenta, solo lo suyo).
create view public.customer_receivables
with (security_invoker = true)
as
with today as (
  select (now() at time zone coalesce((select timezone from public.store_settings where id = 1), 'America/Santo_Domingo'))::date as d
), open_inv as (
  select i.customer_id, i.balance, i.due_date,
         greatest((select d from today) - coalesce(i.due_date, i.created_at::date), 0) as days_overdue,
         coalesce(i.due_date, i.created_at::date) < (select d from today) as overdue
  from public.invoices i
  where i.status = 'issued' and i.balance > 0 and i.customer_id is not null
)
select c.id as customer_id,
       c.full_name,
       c.business_name,
       c.phone,
       c.customer_type,
       c.credit_limit,
       c.credit_days,
       count(*)::integer as open_invoices,
       sum(o.balance) as balance,
       coalesce(sum(o.balance) filter (where o.overdue), 0) as overdue,
       min(o.due_date) as oldest_due,
       max(o.days_overdue)::integer as max_days_overdue,
       coalesce(sum(o.balance) filter (where not o.overdue), 0) as bucket_current,
       coalesce(sum(o.balance) filter (where o.overdue and o.days_overdue between 1 and 30), 0) as bucket_1_30,
       coalesce(sum(o.balance) filter (where o.overdue and o.days_overdue between 31 and 60), 0) as bucket_31_60,
       coalesce(sum(o.balance) filter (where o.overdue and o.days_overdue between 61 and 90), 0) as bucket_61_90,
       coalesce(sum(o.balance) filter (where o.overdue and o.days_overdue > 90), 0) as bucket_90_plus
from open_inv o
join public.customers c on c.id = o.customer_id
group by c.id;

-- Pedidos web (ahora también mayoristas) ------------------------------------------------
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
  v_kind text := coalesce(nullif(p_payload ->> 'kind', ''), 'retail');
  v_units integer;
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

  -- Mayoreo: mayorista aprobado (o mayoreo público) y cantidad mínima del pedido.
  if v_kind not in ('retail', 'wholesale') then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  select sum(quantity) into v_units from _req;
  if v_kind = 'wholesale' then
    if not (v_settings.wholesale_public or private.user_is_wholesale(v_user_id)) then
      raise exception 'wholesale_not_allowed' using errcode = '42501';
    end if;
    if v_units < v_settings.wholesale_min_qty then
      raise exception 'wholesale_min_qty' using errcode = '22023', detail = v_settings.wholesale_min_qty::text;
    end if;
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
         case when v_kind = 'wholesale' then private.variant_price(pv.id, v_units, 'wholesale')
              else pv.retail_price end as unit_price,
         round(case when v_kind = 'wholesale' then private.variant_price(pv.id, v_units, 'wholesale')
                    else pv.retail_price end * r.quantity, 2) as line_total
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
  where branch_id = v_branch and (phone = v_phone or (v_user_id is not null and user_id = v_user_id))
  order by (v_user_id is not null and user_id = v_user_id) desc, created_at
  limit 1;

  if v_customer_id is null then
    insert into public.customers (branch_id, user_id, full_name, phone, email, address)
    values (v_branch, v_user_id, v_name, v_phone, v_email, v_address)
    returning id into v_customer_id;
  else
    update public.customers
    set full_name = case when customer_type = 'wholesale' then full_name else v_name end,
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
    v_branch, v_customer_id, v_user_id, 'web', v_kind, 'new',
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
    'kind', v_order.kind,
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

-- Venta en el POS: escala por total del ticket, límite de crédito y vencimiento --------------
create or replace function public.create_invoice(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_branch uuid := public.default_branch_id();
  v_settings public.store_settings;
  v_session uuid;
  v_list text := coalesce(nullif(p_payload ->> 'price_list', ''), 'retail');
  v_customer public.customers;
  v_customer_id uuid := nullif(p_payload ->> 'customer_id', '')::uuid;
  v_cname text := nullif(btrim(coalesce(p_payload #>> '{customer,name}', '')), '');
  v_cphone text := nullif(regexp_replace(coalesce(p_payload #>> '{customer,phone}', ''), '[^0-9]', '', 'g'), '');
  v_crnc text := nullif(btrim(coalesce(p_payload #>> '{customer,rnc}', '')), '');
  v_order public.orders;
  v_order_id uuid := nullif(p_payload ->> 'order_id', '')::uuid;
  v_notes text := nullif(btrim(coalesce(p_payload ->> 'notes', '')), '');
  v_reason text := nullif(btrim(coalesce(p_payload ->> 'discount_reason', '')), '');
  v_inv_disc numeric := round(coalesce((p_payload ->> 'invoice_discount')::numeric, 0), 2);
  v_shipping numeric := round(coalesce((p_payload ->> 'shipping_cost')::numeric, 0), 2);
  v_count integer;
  v_line_disc numeric;
  v_subtotal numeric;
  v_total numeric;
  v_tax numeric;
  v_noncash numeric := 0;
  v_cash_in numeric := 0;
  v_cash_applied numeric;
  v_change numeric;
  v_paid numeric;
  v_balance numeric;
  v_pay jsonb;
  v_invoice uuid := gen_random_uuid();
  v_code text;
  v_line record;
  v_alloc record;
  v_item_id uuid;
  v_open numeric;
begin
  perform private.require('usar_pos');
  select * into v_settings from public.store_settings where id = 1;

  v_session := private.open_session_of(v_uid, v_branch);
  if v_session is null then
    raise exception 'Abre la caja antes de facturar' using errcode = '22023';
  end if;
  if v_list not in ('retail', 'wholesale') then
    raise exception 'Lista de precios inválida' using errcode = '22023';
  end if;
  if jsonb_typeof(p_payload -> 'items') is distinct from 'array' then
    raise exception 'La factura no tiene productos' using errcode = '22023';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'Las notas son demasiado largas' using errcode = '22023';
  end if;

  -- Pedido web que se convierte en factura.
  if v_order_id is not null then
    select * into v_order from public.orders where id = v_order_id for update;
    if v_order.id is null then
      raise exception 'Pedido no encontrado' using errcode = '22023';
    end if;
    if v_order.status = 'cancelled' then
      raise exception 'El pedido % está cancelado', v_order.number using errcode = '22023';
    end if;
    if v_order.invoice_id is not null then
      raise exception 'El pedido % ya fue facturado', v_order.number using errcode = '22023';
    end if;
    if not p_payload ? 'shipping_cost' then
      v_shipping := v_order.shipping_cost;
    end if;
    if v_customer_id is null and v_cname is null then
      v_customer_id := v_order.customer_id;
      v_cname := v_order.customer_name;
      v_cphone := v_order.customer_phone;
    end if;
  end if;

  -- Cliente: registrado, o se busca/crea por teléfono.
  if v_customer_id is null and v_cphone is not null then
    if char_length(v_cphone) < 7 or char_length(v_cphone) > 15 then
      raise exception 'Teléfono del cliente inválido' using errcode = '22023';
    end if;
    select id into v_customer_id from public.customers
    where branch_id = v_branch and phone = v_cphone and active
    order by created_at
    limit 1;
    if v_customer_id is null and v_cname is not null then
      insert into public.customers (branch_id, full_name, phone, rnc)
      values (v_branch, left(v_cname, 120), v_cphone, v_crnc)
      returning id into v_customer_id;
    end if;
  end if;
  if v_customer_id is not null then
    select * into v_customer from public.customers where id = v_customer_id and active;
    if v_customer.id is null then
      raise exception 'Cliente no encontrado o inactivo' using errcode = '22023';
    end if;
    v_cname := coalesce(v_cname, v_customer.full_name);
    v_cphone := coalesce(v_cphone, v_customer.phone);
    v_crnc := coalesce(v_crnc, v_customer.rnc);
  end if;
  if v_list = 'wholesale' and coalesce(v_customer.customer_type, '') <> 'wholesale' then
    raise exception 'El precio mayorista requiere un cliente mayorista' using errcode = '22023';
  end if;

  -- Líneas con precio de la base.
  drop table if exists _inv_req, _inv_lines;
  create temporary table _inv_req on commit drop as
  select ord::smallint as line_no,
         (e ->> 'variant_id')::uuid as variant_id,
         coalesce(nullif(e ->> 'sale_unit', ''), 'unit') as sale_unit,
         round((e ->> 'quantity')::numeric, 2) as quantity,
         round(coalesce((e ->> 'discount')::numeric, 0), 2) as discount
  from jsonb_array_elements(p_payload -> 'items') with ordinality as t (e, ord);

  select count(*) into v_count from _inv_req;
  if v_count = 0 or v_count > 100 then
    raise exception 'La factura debe tener entre 1 y 100 líneas' using errcode = '22023';
  end if;
  if exists (
    select 1 from _inv_req
    where variant_id is null or sale_unit not in ('unit', 'ml') or quantity is null or quantity <= 0
      or (sale_unit = 'unit' and (quantity <> trunc(quantity) or quantity > 999))
      or (sale_unit = 'ml' and quantity > 10000)
      or discount < 0
  ) then
    raise exception 'Hay líneas con cantidad o descuento inválido' using errcode = '22023';
  end if;

  create temporary table _inv_lines on commit drop as
  select r.line_no, r.variant_id, r.sale_unit, r.quantity, r.discount,
         v.sku, v.kind, v.size_ml,
         p.name as product_name,
         case when r.sale_unit = 'ml' then trim_scale(r.quantity)::text || ' ml sueltos de '
              else '' end
           || case when v.kind = 'decant' then 'Decant ' else '' end || trim_scale(v.size_ml)::text || ' ml'
           as variant_label,
         case when r.sale_unit = 'ml' then round(v.retail_price / v.size_ml, 2) else v.retail_price end as list_price,
         case when r.sale_unit = 'ml' then round(v.retail_price / v.size_ml, 2)
              else private.variant_price(
                v.id,
                (select sum(r2.quantity) from _inv_req r2 where r2.sale_unit = 'unit'),
                v_list)
         end as unit_price,
         -- Unidades para la salida de stock (ml sueltos = fracción del frasco).
         case when r.sale_unit = 'ml' then r.quantity / v.size_ml else r.quantity end as stock_units
  from _inv_req r
  join public.product_variants v on v.id = r.variant_id and v.active
  join public.products p on p.id = v.product_id and p.active;

  if (select count(*) from _inv_lines) <> v_count then
    raise exception 'Hay productos inactivos o inexistentes en la factura' using errcode = '22023';
  end if;
  if exists (select 1 from _inv_lines where sale_unit = 'ml' and kind <> 'bottle') then
    raise exception 'Solo se venden ml sueltos de un frasco' using errcode = '22023';
  end if;
  if exists (select 1 from _inv_lines where discount > round(unit_price * quantity, 2)) then
    raise exception 'El descuento de una línea supera su importe' using errcode = '22023';
  end if;

  select coalesce(sum(discount), 0), coalesce(sum(round(unit_price * quantity, 2) - discount), 0)
  into v_line_disc, v_subtotal
  from _inv_lines;

  if v_inv_disc < 0 or v_inv_disc > v_subtotal then
    raise exception 'El descuento de la factura no es válido' using errcode = '22023';
  end if;
  if (v_line_disc > 0 or v_inv_disc > 0) and not public.has_permission('dar_descuentos') then
    raise exception 'No tienes permiso para aplicar descuentos' using errcode = '42501';
  end if;

  if v_shipping < 0 or v_shipping > 100000 then
    raise exception 'Costo de envío inválido' using errcode = '22023';
  end if;

  -- Impuesto (ITBIS): incluido en el precio por defecto. El envío va aparte, sin ITBIS.
  if v_settings.prices_include_tax then
    v_total := v_subtotal - v_inv_disc;
    v_tax := round(v_total - v_total / (1 + v_settings.tax_rate / 100), 2);
  else
    v_tax := round((v_subtotal - v_inv_disc) * v_settings.tax_rate / 100, 2);
    v_total := v_subtotal - v_inv_disc + v_tax;
  end if;
  v_total := v_total + v_shipping;

  -- Pagos: tarjeta y transferencia no pueden pasar del total; el efectivo da vuelto.
  if p_payload ? 'payments' and jsonb_typeof(p_payload -> 'payments') <> 'array' then
    raise exception 'Pagos inválidos' using errcode = '22023';
  end if;
  for v_pay in select * from jsonb_array_elements(coalesce(p_payload -> 'payments', '[]'::jsonb)) loop
    if v_pay ->> 'method' not in ('cash', 'transfer', 'card')
       or (v_pay ->> 'amount')::numeric is null or (v_pay ->> 'amount')::numeric <= 0 then
      raise exception 'Pago inválido' using errcode = '22023';
    end if;
    if v_pay ->> 'method' = 'cash' then
      v_cash_in := v_cash_in + round((v_pay ->> 'amount')::numeric, 2);
    else
      v_noncash := v_noncash + round((v_pay ->> 'amount')::numeric, 2);
    end if;
  end loop;
  if v_noncash > v_total then
    raise exception 'Los pagos con tarjeta o transferencia superan el total' using errcode = '22023';
  end if;
  v_cash_applied := least(v_cash_in, v_total - v_noncash);
  v_change := v_cash_in - v_cash_applied;
  v_paid := v_noncash + v_cash_applied;
  v_balance := v_total - v_paid;
  if v_balance > 0 and v_customer_id is null then
    raise exception 'Para dejar saldo a crédito elige o registra un cliente' using errcode = '22023';
  end if;
  -- Límite de crédito (null = sin tope). Se bloquea el cliente para que dos ventas
  -- simultáneas no pasen el límite entre las dos.
  if v_balance > 0 and v_customer.credit_limit is not null then
    perform 1 from public.customers where id = v_customer_id for update;
    select coalesce(sum(balance), 0) into v_open
    from public.invoices where customer_id = v_customer_id and status = 'issued' and balance > 0;
    if v_open + v_balance > v_customer.credit_limit then
      raise exception 'Excede el límite de crédito del cliente (disponible %)',
        greatest(v_customer.credit_limit - v_open, 0) using errcode = '22023';
    end if;
  end if;

  -- Guardar ------------------------------------------------------------------------
  v_code := private.next_document_number(v_branch, 'invoice');

  insert into public.invoices (
    id, code, branch_id, cash_session_id, order_id, customer_id, customer_name, customer_phone, customer_rnc,
    price_list, currency_code, subtotal, line_discount_total, invoice_discount, discount_reason, discount_by,
    shipping_cost, tax_rate, prices_include_tax, tax_total, total, paid_total, balance, change_given, notes, cashier_id,
    due_date
  ) values (
    v_invoice, v_code, v_branch, v_session, v_order_id, v_customer_id,
    coalesce(left(v_cname, 120), 'Consumidor final'), v_cphone, v_crnc,
    v_list, v_settings.currency_code, v_subtotal, v_line_disc, v_inv_disc, v_reason,
    case when v_line_disc > 0 or v_inv_disc > 0 then v_uid end,
    v_shipping, v_settings.tax_rate, v_settings.prices_include_tax, v_tax, v_total, v_paid, v_balance, v_change, v_notes, v_uid,
    case when v_balance > 0
         then (now() at time zone v_settings.timezone)::date + coalesce(v_customer.credit_days, 30) end
  );

  for v_line in select * from _inv_lines order by line_no loop
    insert into public.invoice_items (
      id, invoice_id, line_no, variant_id, sku, product_name, variant_label, sale_unit,
      quantity, list_price, unit_price, discount, line_total
    ) values (
      gen_random_uuid(), v_invoice, v_line.line_no, v_line.variant_id, v_line.sku, v_line.product_name,
      v_line.variant_label, v_line.sale_unit, v_line.quantity, v_line.list_price, v_line.unit_price,
      v_line.discount, round(v_line.unit_price * v_line.quantity, 2) - v_line.discount
    )
    returning id into v_item_id;

    begin
      for v_alloc in
        select * from private.consume_stock(
          v_line.variant_id, v_line.stock_units, 'sale', 'invoice_item', v_item_id, null, v_code, v_branch)
      loop
        insert into public.invoice_item_lots (invoice_item_id, lot_id, quantity_ml, unit_cost, cost)
        values (v_item_id, v_alloc.lot_id, v_alloc.quantity_ml, v_alloc.unit_cost, v_alloc.cost);
      end loop;
    exception when sqlstate 'P0001' then
      if sqlerrm = 'insufficient_stock' then
        raise exception 'insufficient_stock' using errcode = 'P0001',
          detail = v_line.product_name || ' ' || v_line.variant_label;
      end if;
      raise;
    end;
  end loop;

  for v_pay in select * from jsonb_array_elements(coalesce(p_payload -> 'payments', '[]'::jsonb)) loop
    continue when v_pay ->> 'method' = 'cash';
    insert into public.payments (invoice_id, branch_id, cash_session_id, method, amount, reference, received_by)
    values (
      v_invoice, v_branch, v_session, v_pay ->> 'method', round((v_pay ->> 'amount')::numeric, 2),
      nullif(left(btrim(coalesce(v_pay ->> 'reference', '')), 80), ''), v_uid
    );
  end loop;
  if v_cash_applied > 0 then
    insert into public.payments (invoice_id, branch_id, cash_session_id, method, amount, tendered, received_by)
    values (v_invoice, v_branch, v_session, 'cash', v_cash_applied, v_cash_in, v_uid);
  end if;

  if v_order_id is not null then
    update public.orders
    set invoice_id = v_invoice,
        status = case when delivery_method = 'pickup' then 'delivered' else status end
    where id = v_order_id;
  end if;

  return jsonb_build_object(
    'id', v_invoice, 'code', v_code, 'total', v_total, 'tax', v_tax,
    'paid', v_paid, 'change', v_change, 'balance', v_balance
  );
end;
$$;

-- Privilegios -----------------------------------------------------------------------------
revoke all on function
  private.user_is_wholesale(uuid),
  private.set_wholesale(uuid, boolean)
from public, anon, authenticated;
revoke all on function public.guard_customer_terms() from public, anon, authenticated;

revoke all on function
  public.apply_wholesale(jsonb),
  public.review_wholesale_application(uuid, boolean, text, numeric, integer),
  public.set_customer_wholesale(uuid, boolean),
  public.add_customer_payment(uuid, text, numeric, text)
from public, anon, authenticated;
grant execute on function
  public.apply_wholesale(jsonb),
  public.review_wholesale_application(uuid, boolean, text, numeric, integer),
  public.set_customer_wholesale(uuid, boolean),
  public.add_customer_payment(uuid, text, numeric, text)
to authenticated;

revoke all on public.customer_receivables from anon, authenticated;
grant select on public.customer_receivables to authenticated;
