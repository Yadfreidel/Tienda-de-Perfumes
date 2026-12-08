begin;

-- Esquema interno con acceso limitado a la función que usa el guardado.
create schema catalog_write;
revoke all on schema catalog_write from public;
grant usage on schema catalog_write to authenticated;

create table catalog_write.product_requests (
  actor_id uuid not null,
  request_id uuid not null,
  fingerprint bytea not null,
  product_id uuid not null references public.products(id),
  primary key (actor_id, request_id)
);
alter table catalog_write.product_requests enable row level security;
revoke all on catalog_write.product_requests from public, anon, authenticated;

create function catalog_write.product_request(p_request uuid, p_product jsonb, p_saved_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_fingerprint bytea := sha256(convert_to(p_product::text, 'UTF8'));
  v_saved catalog_write.product_requests%rowtype;
  v_row record;
  v_units numeric;
  v_cost numeric;
  v_variant uuid;
begin
  if v_actor is null or not public.has_permission('gestionar_productos') then
    raise exception 'Permiso denegado' using errcode = '42501';
  end if;
  if p_request is null then
    raise exception 'Falta el identificador del guardado' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('product:' || v_actor || ':' || p_request, 0));
  select * into v_saved from catalog_write.product_requests
  where actor_id = v_actor and request_id = p_request;
  if found and v_saved.fingerprint is distinct from v_fingerprint then
    raise exception 'product_request_changed' using errcode = '22023';
  end if;

  for v_row in
    select entry, ordinality - 1 as position
    from jsonb_array_elements(p_product -> 'variants') with ordinality as entries(entry, ordinality)
    where entry ->> 'initial_units' is not null
  loop
    if jsonb_typeof(v_row.entry -> 'initial_units') <> 'number' then
      raise exception 'invalid_initial_units' using errcode = '22023', detail = v_row.position::text;
    end if;
    v_units := (v_row.entry ->> 'initial_units')::numeric;
    if v_units < 0 or v_units <> trunc(v_units) or v_units > 100000000 then
      raise exception 'invalid_initial_units' using errcode = '22023', detail = v_row.position::text;
    end if;
    if v_units = 0 then continue; end if;
    if not public.has_permission('gestionar_inventario') then
      raise exception 'initial_stock_permission' using errcode = '42501', detail = v_row.position::text;
    end if;
    if v_row.entry ->> 'kind' is distinct from 'bottle' or v_row.entry ->> 'id' is not null then
      raise exception 'invalid_initial_variant' using errcode = '22023', detail = v_row.position::text;
    end if;
    if jsonb_typeof(v_row.entry -> 'initial_unit_cost') is distinct from 'number' then
      raise exception 'invalid_initial_cost' using errcode = '22023', detail = v_row.position::text;
    end if;
    v_cost := (v_row.entry ->> 'initial_unit_cost')::numeric;
    if v_cost < 0 or v_cost > 10000000 or v_cost <> round(v_cost, 4) then
      raise exception 'invalid_initial_cost' using errcode = '22023', detail = v_row.position::text;
    end if;

    if p_saved_id is not null and v_saved.product_id is null then
      select id into v_variant from public.product_variants
      where product_id = p_saved_id and sku = v_row.entry ->> 'sku' and kind = 'bottle'
      for update;
      if not found or exists (select 1 from public.stock_lots where variant_id = v_variant) then
        raise exception 'invalid_initial_variant' using errcode = '22023', detail = v_row.position::text;
      end if;
      perform private.add_lot(
        p_variant => v_variant, p_units => v_units, p_unit_cost => v_cost,
        p_source => 'adjustment', p_kind => 'adjustment',
        p_reason => 'conteo', p_note => 'Inventario inicial al guardar el producto'
      );
    end if;
  end loop;

  if v_saved.product_id is not null then return v_saved.product_id; end if;
  if p_saved_id is not null then
    insert into catalog_write.product_requests (actor_id, request_id, fingerprint, product_id)
    values (v_actor, p_request, v_fingerprint, p_saved_id);
  end if;
  return p_saved_id;
end;
$$;
revoke execute on function catalog_write.product_request(uuid, jsonb, uuid) from public, anon;
grant execute on function catalog_write.product_request(uuid, jsonb, uuid) to authenticated;

-- El guardado del catálogo conserva SECURITY INVOKER, RLS y sus triggers.
create function public.save_product_with_inventory(p_product jsonb, p_request uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_product uuid;
begin
  v_product := catalog_write.product_request(p_request, p_product, null);
  if v_product is not null then return v_product; end if;
  v_product := public.save_product(p_product);
  return catalog_write.product_request(p_request, p_product, v_product);
end;
$$;
revoke execute on function public.save_product_with_inventory(jsonb, uuid) from public, anon;
grant execute on function public.save_product_with_inventory(jsonb, uuid) to authenticated;

-- Conserva las columnas y RLS de la vista. Las unidades públicas usan la
-- misma disponibilidad que valida las ventas y no incluyen costos ni lotes.
create or replace view public.catalog_products
with (security_invoker = true)
as
select
  p.id, p.slug, p.name, p.gender, p.concentration, p.description,
  p.notes_top, p.notes_heart, p.notes_base, p.image_url, p.gallery,
  p.featured, p.sold_count, p.active, p.created_at,
  b.id as brand_id, b.name as brand_name, b.slug as brand_slug,
  c.id as category_id, c.name as category_name, c.slug as category_slug,
  v.min_price, v.max_size_ml, v.has_decants, v.variants,
  lower(concat_ws(' ', p.name, b.name, c.name, p.concentration,
    array_to_string(p.notes_top || p.notes_heart || p.notes_base, ' '))) as search_text,
  v.in_stock
from public.products p
left join public.brands b on b.id = p.brand_id
left join public.categories c on c.id = p.category_id
join lateral (
  select
    min(pv.retail_price) as min_price,
    max(pv.size_ml) as max_size_ml,
    bool_or(pv.kind = 'decant') as has_decants,
    bool_or(pv.available >= 1) as in_stock,
    jsonb_agg(jsonb_build_object(
      'id', pv.id,
      'sku', pv.sku,
      'kind', pv.kind,
      'size_ml', pv.size_ml,
      'retail_price', pv.retail_price,
      'compare_at_price', pv.compare_at_price,
      'in_stock', pv.available >= 1,
      'available_units', pv.available
    ) order by pv.kind, pv.sort_order, pv.size_ml desc) as variants
  from (
    select x.*, public.variant_available(x.id) as available
    from public.product_variants x
    where x.product_id = p.id and x.active
  ) pv
) v on v.variants is not null
where p.active;

commit;
