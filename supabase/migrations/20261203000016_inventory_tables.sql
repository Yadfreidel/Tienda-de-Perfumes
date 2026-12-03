-- 016 · Inventario: suplidores, compras (contenedores), lotes y movimientos.
--
-- El stock NO es un número por producto: es la suma de lotes. Cada lote guarda
-- su costo real por frasco y los mililitros que le quedan. Se usa ml para que
-- los decants descuenten exacto del frasco madre (10 ml de un frasco de 100 ml).
--
-- Costos: las columnas de costo de stock_lots NO se conceden a los roles del
-- navegador. Se leen solo con las vistas de la migración 017, que exigen el
-- permiso ver_costos. Cajeros y clientes nunca los reciben.

-- Ajustes nuevos -------------------------------------------------------------
alter table public.store_settings
  add column cost_alert_pct numeric(5, 2) not null default 10 check (cost_alert_pct >= 0);

alter table public.product_variants
  add column min_stock integer not null default 0 check (min_stock >= 0);

-- Suplidores -----------------------------------------------------------------
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_name text,
  phone text,
  email text,
  country text,
  currency_code text not null default 'USD' check (currency_code ~ '^[A-Z]{3}$'),
  payment_terms text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index suppliers_name_key on public.suppliers (lower(name));

-- Compras / contenedores -----------------------------------------------------
create sequence public.purchase_order_seq;

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default 'C-' || lpad(nextval('public.purchase_order_seq')::text, 6, '0'),
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  supplier_id uuid not null references public.suppliers (id),
  container_number text,
  order_date date not null default (now() at time zone 'America/Santo_Domingo')::date,
  currency_code text not null default 'USD' check (currency_code ~ '^[A-Z]{3}$'),
  -- Tasa guardada en ESTA compra: 1 unidad de currency_code = exchange_rate en moneda local.
  exchange_rate numeric(14, 6) not null default 1 check (exchange_rate > 0),
  status text not null default 'draft' check (status in ('draft', 'received', 'cancelled')),
  notes text,
  received_at timestamptz,
  received_by uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index purchase_orders_status_idx on public.purchase_orders (branch_id, status, order_date desc);
create index purchase_orders_supplier_idx on public.purchase_orders (supplier_id);

-- Líneas de la compra (borrador). Al recibir, cada línea se convierte en un lote.
create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id),
  quantity integer not null check (quantity > 0),
  -- Precio del suplidor por frasco, en la moneda de la compra.
  supplier_unit_cost numeric(14, 4) not null check (supplier_unit_cost >= 0),
  location text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index purchase_items_order_idx on public.purchase_items (purchase_order_id);
create index purchase_items_variant_idx on public.purchase_items (variant_id);

-- Gastos del contenedor: se reparten entre todas sus unidades.
create table public.purchase_costs (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders (id) on delete cascade,
  kind text not null check (kind in ('flete', 'aduana', 'transporte', 'impuestos', 'otro')),
  description text,
  amount numeric(14, 2) not null check (amount > 0),
  -- Moneda local o la moneda de la compra.
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index purchase_costs_order_idx on public.purchase_costs (purchase_order_id);

-- Importaciones (asistente) ---------------------------------------------------
create table public.import_jobs (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  file_name text not null,
  status text not null default 'imported' check (status in ('imported', 'reverted')),
  row_count integer not null default 0,
  summary jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid(),
  reverted_at timestamptz,
  reverted_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index import_jobs_created_idx on public.import_jobs (created_at desc);

alter table public.products add column import_job_id uuid references public.import_jobs (id);
alter table public.product_variants add column import_job_id uuid references public.import_jobs (id);

-- Lotes -------------------------------------------------------------------------
create sequence public.stock_lot_seq;

create table public.stock_lots (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default 'LT-' || lpad(nextval('public.stock_lot_seq')::text, 6, '0'),
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  variant_id uuid not null references public.product_variants (id),
  source text not null check (source in ('purchase', 'import', 'adjustment')),
  purchase_order_id uuid references public.purchase_orders (id),
  purchase_item_id uuid references public.purchase_items (id),
  supplier_id uuid references public.suppliers (id),
  import_job_id uuid references public.import_jobs (id),
  size_ml numeric(8, 2) not null check (size_ml > 0),
  initial_ml numeric(14, 2) not null check (initial_ml > 0),
  remaining_ml numeric(14, 2) not null check (remaining_ml >= 0 and remaining_ml <= initial_ml),
  -- COSTOS (no se conceden al navegador): real por frasco en moneda local,
  -- y el precio original del suplidor con su moneda y tasa.
  unit_cost numeric(14, 4) not null check (unit_cost >= 0),
  supplier_unit_cost numeric(14, 4),
  currency_code text not null default 'DOP',
  exchange_rate numeric(14, 6) not null default 1,
  location text,
  received_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- PEPS: lotes con existencia, del más viejo al más nuevo.
create index stock_lots_fifo_idx on public.stock_lots (variant_id, branch_id, received_at, created_at)
  where remaining_ml > 0;
create index stock_lots_variant_idx on public.stock_lots (variant_id, received_at desc);
create index stock_lots_order_idx on public.stock_lots (purchase_order_id);
create index stock_lots_import_idx on public.stock_lots (import_job_id);

-- Movimientos: libro de solo agregar -------------------------------------------
create table public.stock_movements (
  id bigint generated always as identity primary key,
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  lot_id uuid not null references public.stock_lots (id),
  -- Variante que se movió (un decant vendido apunta al decant, aunque el lote sea del frasco).
  variant_id uuid not null references public.product_variants (id),
  kind text not null check (kind in ('purchase', 'import', 'sale', 'return', 'adjustment', 'import_revert')),
  quantity_ml numeric(14, 2) not null check (quantity_ml <> 0),
  reason text check (reason in ('conteo', 'merma', 'rotura', 'regalo', 'muestra', 'hallazgo', 'otro')),
  note text,
  ref_type text,
  ref_id uuid,
  actor_id uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (kind <> 'adjustment' or reason is not null)
);
create index stock_movements_lot_idx on public.stock_movements (lot_id, created_at);
create index stock_movements_variant_idx on public.stock_movements (variant_id, created_at desc);
create index stock_movements_ref_idx on public.stock_movements (ref_type, ref_id);
create index stock_movements_created_idx on public.stock_movements (created_at desc);

-- Lista de espera ("Avísame cuando llegue") ---------------------------------------
create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id),
  name text not null,
  phone text not null, -- solo dígitos
  ip_hash text,
  notified_at timestamptz,
  notified_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index waitlist_pending_key on public.waitlist (variant_id, phone) where notified_at is null;
create index waitlist_created_idx on public.waitlist (notified_at nulls first, created_at desc);

-- Triggers ------------------------------------------------------------------------
create trigger suppliers_updated_at before update on public.suppliers
  for each row execute function public.set_updated_at();
create trigger purchase_orders_updated_at before update on public.purchase_orders
  for each row execute function public.set_updated_at();
create trigger purchase_items_updated_at before update on public.purchase_items
  for each row execute function public.set_updated_at();
create trigger purchase_costs_updated_at before update on public.purchase_costs
  for each row execute function public.set_updated_at();
create trigger import_jobs_updated_at before update on public.import_jobs
  for each row execute function public.set_updated_at();
create trigger stock_lots_updated_at before update on public.stock_lots
  for each row execute function public.set_updated_at();
create trigger waitlist_updated_at before update on public.waitlist
  for each row execute function public.set_updated_at();

create trigger suppliers_no_delete before delete on public.suppliers
  for each row execute function public.prevent_delete();
create trigger purchase_orders_no_delete before delete on public.purchase_orders
  for each row execute function public.prevent_delete();
create trigger stock_lots_no_delete before delete on public.stock_lots
  for each row execute function public.prevent_delete();

create trigger audit_suppliers after insert or update on public.suppliers
  for each row execute function public.audit_trigger();
create trigger audit_purchase_orders after insert or update on public.purchase_orders
  for each row execute function public.audit_trigger();
create trigger audit_import_jobs after insert or update on public.import_jobs
  for each row execute function public.audit_trigger();
-- Ajustes de inventario quedan auditados (las ventas tienen su propia factura).
create trigger audit_stock_adjustments after insert on public.stock_movements
  for each row when (new.kind in ('adjustment', 'import_revert'))
  execute function public.audit_trigger();

-- Movimientos: nunca se editan ni se borran.
create or replace function public.prevent_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Los registros de % no se modifican ni se borran', tg_table_name using errcode = '42501';
end;
$$;
create trigger stock_movements_append_only before update or delete on public.stock_movements
  for each row execute function public.prevent_change();

-- Compras: una compra recibida o cancelada queda fija (solo notas). Solo
-- receive_purchase_order puede pasarla a "received".
create or replace function public.guard_purchase_order()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'draft' then
    if (to_jsonb(new) - 'notes' - 'updated_at') is distinct from (to_jsonb(old) - 'notes' - 'updated_at') then
      raise exception 'La compra % ya está cerrada; solo se pueden cambiar las notas', old.code using errcode = '42501';
    end if;
  elsif new.status = 'received' and coalesce(current_setting('l7.receiving', true), '') <> 'on' then
    raise exception 'Use "Recibir compra" para ingresar la mercancía' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger purchase_orders_guard before update on public.purchase_orders
  for each row execute function public.guard_purchase_order();

-- Solo frascos entran en lotes: los decants salen del frasco madre.
create or replace function public.guard_bottle_variant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.product_variants where id = new.variant_id and kind <> 'bottle') then
    raise exception 'Solo los frascos entran al inventario; los decants descuentan del frasco madre'
      using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger purchase_items_bottle before insert or update of variant_id on public.purchase_items
  for each row execute function public.guard_bottle_variant();
create trigger stock_lots_bottle before insert or update of variant_id on public.stock_lots
  for each row execute function public.guard_bottle_variant();

-- RLS ---------------------------------------------------------------------------------
alter table public.suppliers       enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_items  enable row level security;
alter table public.purchase_costs  enable row level security;
alter table public.import_jobs     enable row level security;
alter table public.stock_lots      enable row level security;
alter table public.stock_movements enable row level security;
alter table public.waitlist        enable row level security;

revoke all on public.suppliers, public.purchase_orders, public.purchase_items, public.purchase_costs,
  public.import_jobs, public.stock_lots, public.stock_movements, public.waitlist
  from anon, authenticated;
revoke all on sequence public.purchase_order_seq, public.stock_lot_seq from anon, authenticated;
revoke execute on function public.prevent_change(), public.guard_purchase_order(), public.guard_bottle_variant()
  from public, anon, authenticated;

-- Suplidores: inventario.
grant select, insert, update on public.suppliers to authenticated;
create policy suppliers_read on public.suppliers for select to authenticated
  using (public.has_permission('gestionar_inventario'));
create policy suppliers_insert on public.suppliers for insert to authenticated
  with check (public.has_permission('gestionar_inventario'));
create policy suppliers_update on public.suppliers for update to authenticated
  using (public.has_permission('gestionar_inventario')) with check (public.has_permission('gestionar_inventario'));

-- Compras: tienen precios de suplidor → inventario Y ver_costos.
grant select, insert on public.purchase_orders to authenticated;
grant update (supplier_id, container_number, order_date, currency_code, exchange_rate, status, notes)
  on public.purchase_orders to authenticated;
grant usage on sequence public.purchase_order_seq to authenticated;
create policy purchase_orders_read on public.purchase_orders for select to authenticated
  using (public.has_permission('gestionar_inventario') and public.has_permission('ver_costos'));
create policy purchase_orders_insert on public.purchase_orders for insert to authenticated
  with check (status = 'draft' and public.has_permission('gestionar_inventario') and public.has_permission('ver_costos'));
create policy purchase_orders_update on public.purchase_orders for update to authenticated
  using (public.has_permission('gestionar_inventario') and public.has_permission('ver_costos'))
  with check (status in ('draft', 'cancelled'));

grant select, insert, update, delete on public.purchase_items, public.purchase_costs to authenticated;
create policy purchase_items_read on public.purchase_items for select to authenticated
  using (public.has_permission('gestionar_inventario') and public.has_permission('ver_costos'));
create policy purchase_items_write on public.purchase_items for all to authenticated
  using (
    public.has_permission('gestionar_inventario') and public.has_permission('ver_costos')
    and exists (select 1 from public.purchase_orders o where o.id = purchase_order_id and o.status = 'draft')
  )
  with check (
    public.has_permission('gestionar_inventario') and public.has_permission('ver_costos')
    and exists (select 1 from public.purchase_orders o where o.id = purchase_order_id and o.status = 'draft')
  );
create policy purchase_costs_read on public.purchase_costs for select to authenticated
  using (public.has_permission('gestionar_inventario') and public.has_permission('ver_costos'));
create policy purchase_costs_write on public.purchase_costs for all to authenticated
  using (
    public.has_permission('gestionar_inventario') and public.has_permission('ver_costos')
    and exists (select 1 from public.purchase_orders o where o.id = purchase_order_id and o.status = 'draft')
  )
  with check (
    public.has_permission('gestionar_inventario') and public.has_permission('ver_costos')
    and exists (select 1 from public.purchase_orders o where o.id = purchase_order_id and o.status = 'draft')
  );

-- Importaciones: solo lectura (se crean con import_inventory).
grant select on public.import_jobs to authenticated;
create policy import_jobs_read on public.import_jobs for select to authenticated
  using (public.has_permission('gestionar_inventario'));

-- Lotes: el personal ve existencias, SIN columnas de costo.
grant select (
  id, code, branch_id, variant_id, source, purchase_order_id, supplier_id, import_job_id,
  size_ml, initial_ml, remaining_ml, location, received_at, created_at, updated_at
) on public.stock_lots to authenticated;
grant update (location) on public.stock_lots to authenticated;
create policy stock_lots_read on public.stock_lots for select to authenticated using (public.is_staff());
create policy stock_lots_update on public.stock_lots for update to authenticated
  using (public.has_permission('gestionar_inventario')) with check (public.has_permission('gestionar_inventario'));

-- Movimientos: lectura para inventario y POS. Se escriben solo con funciones.
grant select on public.stock_movements to authenticated;
create policy stock_movements_read on public.stock_movements for select to authenticated
  using (public.has_permission('gestionar_inventario') or public.has_permission('usar_pos'));

-- Lista de espera: el público se anota por el servidor (join_waitlist).
grant select on public.waitlist to authenticated;
grant update (notified_at, notified_by) on public.waitlist to authenticated;
create policy waitlist_read on public.waitlist for select to authenticated
  using (public.has_permission('gestionar_inventario') or public.has_permission('gestionar_pedidos'));
create policy waitlist_update on public.waitlist for update to authenticated
  using (public.has_permission('gestionar_inventario') or public.has_permission('gestionar_pedidos'))
  with check (public.has_permission('gestionar_inventario') or public.has_permission('gestionar_pedidos'));
