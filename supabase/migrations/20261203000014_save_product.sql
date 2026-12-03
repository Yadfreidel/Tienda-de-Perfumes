-- 014 · Guardar producto y presentaciones en UNA transacción.
-- SECURITY INVOKER: corre con los permisos de quien llama, así que RLS y los
-- triggers (editar_precios, auditoría) aplican igual que en escrituras directas.
-- Si algo falla, no se guarda nada.
--
-- p_product:
-- { id?, name, brand_id, category_id, gender, concentration, description,
--   notes_top[], notes_heart[], notes_base[], image_url, featured, active,
--   variants: [{ id?, sku, barcode, kind, size_ml, retail_price, compare_at_price, active }] }

create or replace function public.save_product(p_product jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := nullif(p_product ->> 'id', '')::uuid;
  v_slug text;
  v_base text;
  v_n integer := 1;
  v_source uuid;
  v_variant jsonb;
  v_variant_id uuid;
  v_rows integer;
begin
  if v_id is null then
    v_base := coalesce(nullif(public.slugify(p_product ->> 'name'), ''), 'producto');
    v_slug := v_base;
    while exists (select 1 from public.products where slug = v_slug) loop
      v_n := v_n + 1;
      v_slug := v_base || '-' || v_n;
    end loop;

    insert into public.products (
      slug, name, brand_id, category_id, gender, concentration, description,
      notes_top, notes_heart, notes_base, image_url, featured, active
    ) values (
      v_slug,
      p_product ->> 'name',
      nullif(p_product ->> 'brand_id', '')::uuid,
      nullif(p_product ->> 'category_id', '')::uuid,
      p_product ->> 'gender',
      nullif(p_product ->> 'concentration', ''),
      nullif(p_product ->> 'description', ''),
      coalesce(array(select jsonb_array_elements_text(p_product -> 'notes_top')), '{}'),
      coalesce(array(select jsonb_array_elements_text(p_product -> 'notes_heart')), '{}'),
      coalesce(array(select jsonb_array_elements_text(p_product -> 'notes_base')), '{}'),
      nullif(p_product ->> 'image_url', ''),
      coalesce((p_product ->> 'featured')::boolean, false),
      coalesce((p_product ->> 'active')::boolean, true)
    )
    returning id into v_id;
  else
    update public.products set
      name = p_product ->> 'name',
      brand_id = nullif(p_product ->> 'brand_id', '')::uuid,
      category_id = nullif(p_product ->> 'category_id', '')::uuid,
      gender = p_product ->> 'gender',
      concentration = nullif(p_product ->> 'concentration', ''),
      description = nullif(p_product ->> 'description', ''),
      notes_top = coalesce(array(select jsonb_array_elements_text(p_product -> 'notes_top')), '{}'),
      notes_heart = coalesce(array(select jsonb_array_elements_text(p_product -> 'notes_heart')), '{}'),
      notes_base = coalesce(array(select jsonb_array_elements_text(p_product -> 'notes_base')), '{}'),
      image_url = nullif(p_product ->> 'image_url', ''),
      featured = coalesce((p_product ->> 'featured')::boolean, false),
      active = coalesce((p_product ->> 'active')::boolean, true)
    where id = v_id;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'Producto no encontrado o sin permiso' using errcode = '42501';
    end if;
  end if;

  -- Frascos primero; los decants salen del frasco activo más grande.
  for v_variant in
    select e from jsonb_array_elements(coalesce(p_product -> 'variants', '[]'::jsonb)) e
    order by (e ->> 'kind') = 'decant'
  loop
    if v_variant ->> 'kind' = 'decant' then
      select id into v_source
      from public.product_variants
      where product_id = v_id and kind = 'bottle' and active
      order by size_ml desc
      limit 1;
      if v_source is null then
        raise exception 'Los decants necesitan un frasco activo' using errcode = '22023';
      end if;
    else
      v_source := null;
    end if;

    v_variant_id := nullif(v_variant ->> 'id', '')::uuid;
    if v_variant_id is null then
      insert into public.product_variants (
        product_id, sku, barcode, kind, size_ml, retail_price, compare_at_price, source_variant_id, active
      ) values (
        v_id,
        v_variant ->> 'sku',
        nullif(v_variant ->> 'barcode', ''),
        v_variant ->> 'kind',
        (v_variant ->> 'size_ml')::numeric,
        (v_variant ->> 'retail_price')::numeric,
        nullif(v_variant ->> 'compare_at_price', '')::numeric,
        v_source,
        coalesce((v_variant ->> 'active')::boolean, true)
      );
    else
      update public.product_variants set
        sku = v_variant ->> 'sku',
        barcode = nullif(v_variant ->> 'barcode', ''),
        kind = v_variant ->> 'kind',
        size_ml = (v_variant ->> 'size_ml')::numeric,
        retail_price = (v_variant ->> 'retail_price')::numeric,
        compare_at_price = nullif(v_variant ->> 'compare_at_price', '')::numeric,
        source_variant_id = v_source,
        active = coalesce((v_variant ->> 'active')::boolean, true)
      where id = v_variant_id and product_id = v_id;
      get diagnostics v_rows = row_count;
      if v_rows = 0 then
        raise exception 'Presentación no encontrada o sin permiso' using errcode = '42501';
      end if;
    end if;
  end loop;

  return v_id;
end;
$$;

revoke execute on function public.save_product(jsonb) from public, anon;
grant execute on function public.save_product(jsonb) to authenticated;
