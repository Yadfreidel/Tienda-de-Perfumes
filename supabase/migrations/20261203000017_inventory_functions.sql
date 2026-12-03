-- 017 · Inventario: funciones transaccionales y vistas.
--
-- Esquema private: funciones internas que NO se exponen por la API. Solo las
-- llaman otras funciones de la base (recibir compras, ajustes, importación y,
-- en la Fase 3, la facturación).

create schema if not exists private;
revoke all on schema private from public;

-- Asignación de stock que devuelve una salida (un registro por lote usado).
create type private.stock_allocation as (
  lot_id uuid,
  quantity_ml numeric,
  unit_cost numeric,  -- costo real por frasco del lote
  cost numeric        -- costo de lo que salió = ml × unit_cost / size_ml
);

-- Variante que lleva el stock: el frasco madre si es decant.
create or replace function private.stock_variant(p_variant uuid)
returns table (stock_variant_id uuid, variant_kind text, variant_size numeric)
language sql
stable
set search_path = ''
as $$
  select coalesce(case when v.kind = 'decant' then v.source_variant_id end, v.id), v.kind, v.size_ml
  from public.product_variants v
  where v.id = p_variant;
$$;

-- Crea un lote con su movimiento de entrada.
create or replace function private.add_lot(
  p_variant uuid,
  p_units numeric,
  p_unit_cost numeric,
  p_source text,
  p_kind text,
  p_received_at timestamptz default now(),
  p_supplier uuid default null,
  p_purchase_order uuid default null,
  p_purchase_item uuid default null,
  p_import_job uuid default null,
  p_supplier_unit_cost numeric default null,
  p_currency text default 'DOP',
  p_rate numeric default 1,
  p_location text default null,
  p_reason text default null,
  p_note text default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_size numeric;
  v_lot uuid;
  v_ml numeric;
begin
  select size_ml into v_size from public.product_variants where id = p_variant and kind = 'bottle';
  if v_size is null then
    raise exception 'Solo los frascos entran al inventario' using errcode = '22023';
  end if;
  v_ml := round(p_units * v_size, 2);
  if v_ml <= 0 then
    raise exception 'La cantidad debe ser mayor que cero' using errcode = '22023';
  end if;

  insert into public.stock_lots (
    variant_id, source, purchase_order_id, purchase_item_id, supplier_id, import_job_id,
    size_ml, initial_ml, remaining_ml, unit_cost, supplier_unit_cost, currency_code, exchange_rate,
    location, received_at
  ) values (
    p_variant, p_source, p_purchase_order, p_purchase_item, p_supplier, p_import_job,
    v_size, v_ml, v_ml, round(p_unit_cost, 4), p_supplier_unit_cost, p_currency, p_rate,
    nullif(btrim(coalesce(p_location, '')), ''), p_received_at
  )
  returning id into v_lot;

  insert into public.stock_movements (lot_id, variant_id, kind, quantity_ml, reason, note, ref_type, ref_id)
  values (
    v_lot, p_variant, p_kind, v_ml, p_reason, p_note,
    case when p_purchase_order is not null then 'purchase_order' when p_import_job is not null then 'import_job' end,
    coalesce(p_purchase_order, p_import_job)
  );
  return v_lot;
end;
$$;

-- SALIDA DE STOCK PEPS (FIFO). Una sola función para ventas, mermas y ajustes.
--   * Frasco completo: toma frascos enteros del lote más viejo primero.
--   * Decant (ml): primero termina frascos ya abiertos; luego abre el lote más viejo.
-- Bloquea los lotes (FOR UPDATE) para que dos ventas simultáneas no dejen
-- stock negativo. Si no alcanza, lanza error y no se guarda nada.
create or replace function private.consume_stock(
  p_variant uuid,
  p_quantity numeric,          -- unidades de la variante (frascos o decants)
  p_kind text,                 -- sale | adjustment
  p_ref_type text default null,
  p_ref_id uuid default null,
  p_reason text default null,
  p_note text default null,
  p_branch uuid default null
)
returns setof private.stock_allocation
language plpgsql
set search_path = ''
as $$
declare
  v_branch uuid := coalesce(p_branch, public.default_branch_id());
  v_stock_variant uuid;
  v_kind text;
  v_size numeric;
  v_need numeric;
  v_take numeric;
  v_full numeric;
  v_lot record;
  v_out private.stock_allocation;
  v_by_ml boolean;
begin
  select stock_variant_id, variant_kind, variant_size into v_stock_variant, v_kind, v_size
  from private.stock_variant(p_variant);
  if v_stock_variant is null then
    raise exception 'La presentación no existe o el decant no tiene frasco madre' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La cantidad debe ser mayor que cero' using errcode = '22023';
  end if;

  v_need := round(p_quantity * v_size, 2);
  -- Por ml: decants, o salidas que no son frascos enteros (merma de un frasco abierto).
  v_by_ml := v_kind = 'decant' or p_quantity <> trunc(p_quantity);

  for v_lot in
    select l.id, l.remaining_ml, l.size_ml, l.unit_cost
    from public.stock_lots l
    where l.variant_id = v_stock_variant and l.branch_id = v_branch and l.remaining_ml > 0
    order by
      case when v_by_ml and mod(l.remaining_ml, l.size_ml) > 0 then 0 else 1 end,
      l.received_at, l.created_at, l.id
    for update
  loop
    exit when v_need <= 0;
    if v_by_ml then
      v_take := least(v_lot.remaining_ml, v_need);
    else
      v_full := trunc(v_lot.remaining_ml / v_lot.size_ml) * v_lot.size_ml;
      v_take := least(v_full, v_need);
    end if;
    continue when v_take <= 0;

    update public.stock_lots set remaining_ml = remaining_ml - v_take where id = v_lot.id;
    insert into public.stock_movements (branch_id, lot_id, variant_id, kind, quantity_ml, reason, note, ref_type, ref_id)
    values (v_branch, v_lot.id, p_variant, p_kind, -v_take, p_reason, p_note, p_ref_type, p_ref_id);

    v_out.lot_id := v_lot.id;
    v_out.quantity_ml := v_take;
    v_out.unit_cost := v_lot.unit_cost;
    v_out.cost := round(v_take * v_lot.unit_cost / v_lot.size_ml, 4);
    return next v_out;
    v_need := v_need - v_take;
  end loop;

  if v_need > 0 then
    raise exception 'insufficient_stock' using errcode = 'P0001',
      detail = format('Faltan %s ml de la presentación %s', v_need, p_variant);
  end if;
end;
$$;

-- Devuelve stock AL LOTE ORIGINAL (anulaciones y devoluciones, Fase 3).
create or replace function private.restore_stock(
  p_lot uuid,
  p_quantity_ml numeric,
  p_variant uuid,
  p_ref_type text default null,
  p_ref_id uuid default null,
  p_note text default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_lot public.stock_lots;
begin
  select * into v_lot from public.stock_lots where id = p_lot for update;
  if v_lot.id is null then
    raise exception 'Lote no encontrado' using errcode = '22023';
  end if;
  if p_quantity_ml <= 0 or v_lot.remaining_ml + p_quantity_ml > v_lot.initial_ml then
    raise exception 'La devolución supera lo que salió del lote %', v_lot.code using errcode = '22023';
  end if;
  update public.stock_lots set remaining_ml = remaining_ml + p_quantity_ml where id = p_lot;
  insert into public.stock_movements (branch_id, lot_id, variant_id, kind, quantity_ml, note, ref_type, ref_id)
  values (v_lot.branch_id, p_lot, p_variant, 'return', p_quantity_ml, p_note, p_ref_type, p_ref_id);
end;
$$;

-- Costo promedio ponderado por frasco (lectura secundaria de reportes).
create or replace function private.weighted_cost(p_variant uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select round(sum(l.initial_ml * l.unit_cost / l.size_ml) / nullif(sum(l.initial_ml / l.size_ml), 0), 4)
  from public.stock_lots l
  where l.variant_id = p_variant and l.source in ('purchase', 'import');
$$;

-- Unidades disponibles para vender de una variante (frascos enteros o decants).
-- Pública: la tienda solo la usa para mostrar "Agotado"; no devuelve costos.
create or replace function public.variant_available(p_variant uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when v.kind = 'bottle' then coalesce((
      select sum(trunc(l.remaining_ml / l.size_ml))
      from public.stock_lots l
      where l.variant_id = v.id and l.remaining_ml > 0 and l.branch_id = public.default_branch_id()
    ), 0)
    else coalesce(trunc((
      select sum(l.remaining_ml)
      from public.stock_lots l
      where l.variant_id = v.source_variant_id and l.remaining_ml > 0 and l.branch_id = public.default_branch_id()
    ) / v.size_ml), 0)
  end
  from public.product_variants v
  where v.id = p_variant;
$$;

-- RECIBIR COMPRA: calcula el costo real y crea un lote por línea.
--   costo_real = precio_suplidor × tasa + (gastos_del_contenedor / unidades_del_contenedor)
create or replace function private.receive_purchase_order(p_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_po public.purchase_orders;
  v_local text;
  v_units integer;
  v_extra numeric;
  v_per_unit numeric;
  v_rate numeric;
  v_item record;
  v_lots integer := 0;
begin
  select * into v_po from public.purchase_orders where id = p_id for update;
  if v_po.id is null then
    raise exception 'Compra no encontrada' using errcode = '22023';
  end if;
  if v_po.status <> 'draft' then
    raise exception 'La compra % ya fue %', v_po.code,
      case v_po.status when 'received' then 'recibida' else 'cancelada' end using errcode = '22023';
  end if;

  select currency_code into v_local from public.store_settings where id = 1;
  v_rate := case when v_po.currency_code = v_local then 1 else v_po.exchange_rate end;

  select coalesce(sum(quantity), 0) into v_units from public.purchase_items where purchase_order_id = p_id;
  if v_units = 0 then
    raise exception 'La compra no tiene productos' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.purchase_costs
    where purchase_order_id = p_id and currency_code not in (v_local, v_po.currency_code)
  ) then
    raise exception 'Los gastos deben estar en % o en %', v_local, v_po.currency_code using errcode = '22023';
  end if;
  select coalesce(sum(amount * case when currency_code = v_local then 1 else v_rate end), 0)
  into v_extra
  from public.purchase_costs where purchase_order_id = p_id;
  v_per_unit := v_extra / v_units;

  for v_item in
    select * from public.purchase_items where purchase_order_id = p_id order by created_at, id
  loop
    perform private.add_lot(
      p_variant => v_item.variant_id,
      p_units => v_item.quantity,
      p_unit_cost => v_item.supplier_unit_cost * v_rate + v_per_unit,
      p_source => 'purchase',
      p_kind => 'purchase',
      p_supplier => v_po.supplier_id,
      p_purchase_order => v_po.id,
      p_purchase_item => v_item.id,
      p_supplier_unit_cost => v_item.supplier_unit_cost,
      p_currency => v_po.currency_code,
      p_rate => v_rate,
      p_location => v_item.location
    );
    v_lots := v_lots + 1;
  end loop;

  perform set_config('l7.receiving', 'on', true);
  update public.purchase_orders
  set status = 'received', received_at = now(), received_by = auth.uid(),
      exchange_rate = v_rate
  where id = p_id;
  perform set_config('l7.receiving', '', true);

  return jsonb_build_object('lots', v_lots, 'units', v_units, 'extra_per_unit', round(v_per_unit, 4));
end;
$$;

create or replace function public.receive_purchase_order(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.has_permission('gestionar_inventario') and public.has_permission('ver_costos')) then
    raise exception 'Permiso denegado' using errcode = '42501';
  end if;
  return private.receive_purchase_order(p_id);
end;
$$;

-- AJUSTE de inventario con motivo obligatorio. p_units en frascos (admite
-- fracciones para frascos abiertos: 0.5 = medio frasco). Positivo = entrada.
create or replace function public.adjust_stock(p_variant uuid, p_units numeric, p_reason text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_cost numeric;
begin
  if not public.has_permission('gestionar_inventario') then
    raise exception 'Permiso denegado' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('conteo', 'merma', 'rotura', 'regalo', 'muestra', 'hallazgo', 'otro') then
    raise exception 'Indique el motivo del ajuste' using errcode = '22023';
  end if;
  if p_reason = 'otro' and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'Explique el motivo en la nota' using errcode = '22023';
  end if;
  select kind into v_kind from public.product_variants where id = p_variant;
  if v_kind is distinct from 'bottle' then
    raise exception 'Los ajustes se hacen sobre el frasco; los decants salen de él' using errcode = '22023';
  end if;
  if p_units is null or p_units = 0 then
    raise exception 'La cantidad no puede ser cero' using errcode = '22023';
  end if;

  if p_units < 0 then
    perform private.consume_stock(p_variant, -p_units, 'adjustment', 'adjustment', null, p_reason, p_note);
  else
    -- Entrada sin compra: se valora al último costo conocido (o promedio).
    select l.unit_cost into v_cost
    from public.stock_lots l
    where l.variant_id = p_variant and l.source in ('purchase', 'import')
    order by l.received_at desc, l.created_at desc
    limit 1;
    perform private.add_lot(
      p_variant => p_variant,
      p_units => p_units,
      p_unit_cost => coalesce(v_cost, private.weighted_cost(p_variant), 0),
      p_source => 'adjustment',
      p_kind => 'adjustment',
      p_reason => p_reason,
      p_note => p_note
    );
  end if;
end;
$$;

-- CONTEO FÍSICO: deja el stock en lo contado (en ml) y registra la diferencia.
create or replace function public.set_stock_count(p_variant uuid, p_counted_ml numeric, p_note text default null)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_size numeric;
  v_current numeric;
  v_delta numeric;
begin
  if not public.has_permission('gestionar_inventario') then
    raise exception 'Permiso denegado' using errcode = '42501';
  end if;
  if p_counted_ml is null or p_counted_ml < 0 then
    raise exception 'El conteo no puede ser negativo' using errcode = '22023';
  end if;
  select size_ml into v_size from public.product_variants where id = p_variant and kind = 'bottle';
  if v_size is null then
    raise exception 'Los conteos se hacen sobre frascos' using errcode = '22023';
  end if;
  perform 1 from public.stock_lots where variant_id = p_variant and remaining_ml > 0 for update;
  select coalesce(sum(remaining_ml), 0) into v_current
  from public.stock_lots where variant_id = p_variant and branch_id = public.default_branch_id();
  v_delta := p_counted_ml - v_current;
  if v_delta <> 0 then
    perform public.adjust_stock(p_variant, v_delta / v_size, 'conteo', p_note);
  end if;
  return v_delta;
end;
$$;

-- VISTAS ----------------------------------------------------------------------------

-- Existencias por frasco (SIN costos). security_invoker: respeta RLS (personal).
create view public.inventory_levels
with (security_invoker = true)
as
select
  v.id as variant_id,
  v.product_id,
  p.name as product_name,
  b.name as brand_name,
  v.sku,
  v.barcode,
  v.size_ml,
  v.min_stock,
  v.active and p.active as active,
  coalesce(s.remaining_ml, 0) as remaining_ml,
  coalesce(s.full_units, 0) as full_units,
  coalesce(s.remaining_ml, 0) - coalesce(s.full_units, 0) * v.size_ml as open_ml,
  coalesce(s.lot_count, 0) as lot_count,
  coalesce(s.full_units, 0) <= v.min_stock as low_stock,
  s.locations,
  (select count(*) from public.product_variants d where d.source_variant_id = v.id and d.active) as decant_count
from public.product_variants v
join public.products p on p.id = v.product_id
left join public.brands b on b.id = p.brand_id
left join lateral (
  select
    sum(l.remaining_ml) as remaining_ml,
    sum(trunc(l.remaining_ml / l.size_ml)) as full_units,
    count(*) as lot_count,
    array_agg(distinct l.location) filter (where l.location is not null) as locations
  from public.stock_lots l
  where l.variant_id = v.id and l.remaining_ml > 0
) s on true
where v.kind = 'bottle' and public.is_staff();

-- Costos por lote con variación contra la compra anterior. NO es security_invoker:
-- corre como dueño y filtra con ver_costos, así ningún otro rol ve costos.
create view public.lot_costs as
select
  l.id as lot_id,
  l.code,
  l.variant_id,
  v.sku,
  p.id as product_id,
  p.name as product_name,
  v.size_ml,
  v.retail_price,
  l.source,
  l.supplier_id,
  s.name as supplier_name,
  l.purchase_order_id,
  po.code as purchase_order_code,
  l.import_job_id,
  l.received_at,
  round(l.initial_ml / l.size_ml, 4) as units,
  round(l.remaining_ml / l.size_ml, 4) as remaining_units,
  l.unit_cost,
  l.supplier_unit_cost,
  l.currency_code,
  l.exchange_rate,
  lag(l.unit_cost) over w as previous_unit_cost,
  round((l.unit_cost - lag(l.unit_cost) over w) / nullif(lag(l.unit_cost) over w, 0) * 100, 2) as change_pct,
  round(case when v.retail_price > 0 then (v.retail_price - l.unit_cost) / v.retail_price * 100 end, 2) as margin_pct
from public.stock_lots l
join public.product_variants v on v.id = l.variant_id
join public.products p on p.id = v.product_id
left join public.suppliers s on s.id = l.supplier_id
left join public.purchase_orders po on po.id = l.purchase_order_id
where l.source in ('purchase', 'import')
  and public.has_permission('ver_costos')
window w as (partition by l.variant_id order by l.received_at, l.created_at);

-- Valor del inventario por variante (costo PEPS real y promedio ponderado).
create view public.variant_costs as
select
  v.id as variant_id,
  v.sku,
  p.name as product_name,
  v.size_ml,
  v.retail_price,
  coalesce(sum(l.remaining_ml / l.size_ml), 0) as units_on_hand,
  coalesce(round(sum(l.remaining_ml * l.unit_cost / l.size_ml), 2), 0) as stock_value_cost,
  round(coalesce(sum(l.remaining_ml / l.size_ml), 0) * v.retail_price, 2) as stock_value_retail,
  -- (calculado aquí y no con private.weighted_cost: quien consulta una vista
  -- necesita EXECUTE sobre las funciones que la vista llama)
  (select round(sum(l3.initial_ml * l3.unit_cost / l3.size_ml) / nullif(sum(l3.initial_ml / l3.size_ml), 0), 4)
   from public.stock_lots l3
   where l3.variant_id = v.id and l3.source in ('purchase', 'import')) as weighted_unit_cost,
  (select l2.unit_cost from public.stock_lots l2
   where l2.variant_id = v.id and l2.source in ('purchase', 'import')
   order by l2.received_at desc, l2.created_at desc limit 1) as last_unit_cost
from public.product_variants v
join public.products p on p.id = v.product_id
left join public.stock_lots l on l.variant_id = v.id and l.remaining_ml > 0
where v.kind = 'bottle' and public.has_permission('ver_costos')
group by v.id, v.sku, p.name, v.size_ml, v.retail_price;

-- Privilegios -----------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function
  public.variant_available(uuid), public.receive_purchase_order(uuid),
  public.adjust_stock(uuid, numeric, text, text), public.set_stock_count(uuid, numeric, text)
from public, anon, authenticated;

grant execute on function public.variant_available(uuid) to anon, authenticated;
grant execute on function
  public.receive_purchase_order(uuid), public.adjust_stock(uuid, numeric, text, text),
  public.set_stock_count(uuid, numeric, text)
to authenticated;

revoke all on public.inventory_levels, public.lot_costs, public.variant_costs from anon, authenticated;
grant select on public.inventory_levels, public.lot_costs, public.variant_costs to authenticated;
