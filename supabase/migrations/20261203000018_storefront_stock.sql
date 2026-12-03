-- 018 · Stock en vivo en la tienda.
--   * El catálogo indica qué presentaciones están disponibles ("Agotado" si no).
--     Solo expone sí/no, nunca cantidades ni costos.
--   * Un pedido web no puede pedir más de lo que hay en existencia.
--   * Lista de espera "Avísame cuando llegue".

create or replace view public.catalog_products
with (security_invoker = true)
as
select
  p.id,
  p.slug,
  p.name,
  p.gender,
  p.concentration,
  p.description,
  p.notes_top,
  p.notes_heart,
  p.notes_base,
  p.image_url,
  p.gallery,
  p.featured,
  p.sold_count,
  p.active,
  p.created_at,
  b.id as brand_id,
  b.name as brand_name,
  b.slug as brand_slug,
  c.id as category_id,
  c.name as category_name,
  c.slug as category_slug,
  v.min_price,
  v.max_size_ml,
  v.has_decants,
  v.variants,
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
      'in_stock', pv.available >= 1
    ) order by pv.kind, pv.sort_order, pv.size_ml desc) as variants
  from (
    select x.*, public.variant_available(x.id) as available
    from public.product_variants x
    where x.product_id = p.id and x.active
  ) pv
) v on v.variants is not null
where p.active;

-- Pedido web: valida existencia de cada línea.
create or replace function public.check_order_item_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.orders o where o.id = new.order_id and o.channel = 'web')
     and public.variant_available(new.variant_id) < new.quantity then
    raise exception 'out_of_stock' using errcode = '22023',
      detail = new.product_name || ' ' || new.variant_label;
  end if;
  return new;
end;
$$;
create trigger order_items_stock before insert on public.order_items
  for each row execute function public.check_order_item_stock();

-- Lista de espera. Solo la llama el servidor (service_role) tras validar.
-- p_payload: { "variant_id": "uuid", "name": "...", "phone": "809...", "ip_hash": "..." }
create or replace function public.join_waitlist(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_variant uuid := nullif(p_payload ->> 'variant_id', '')::uuid;
  v_name text := btrim(coalesce(p_payload ->> 'name', ''));
  v_phone text := regexp_replace(coalesce(p_payload ->> 'phone', ''), '[^0-9]', '', 'g');
  v_ip text := nullif(p_payload ->> 'ip_hash', '');
begin
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if char_length(v_phone) < 7 or char_length(v_phone) > 15 then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.product_variants v join public.products p on p.id = v.product_id
    where v.id = v_variant and v.active and p.active
  ) then
    raise exception 'unavailable_items' using errcode = '22023';
  end if;
  if v_ip is not null and not public.hit_rate_limit('waitlist:ip:' || v_ip, 10, 600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if not public.hit_rate_limit('waitlist:phone:' || v_phone, 10, 600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.waitlist (variant_id, name, phone, ip_hash)
  values (v_variant, v_name, v_phone, v_ip)
  on conflict (variant_id, phone) where notified_at is null
  do update set name = excluded.name, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.check_order_item_stock(), public.join_waitlist(jsonb) from public, anon, authenticated;
grant execute on function public.join_waitlist(jsonb) to service_role;
grant select on public.catalog_products to anon, authenticated;
