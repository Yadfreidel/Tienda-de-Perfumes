-- 019 · Asistente de importación del inventario existente.
--
-- import_inventory recibe las filas ya validadas en el navegador y, en UNA
-- transacción, crea marcas, categorías, suplidores, productos y frascos que no
-- existan, y registra el stock como LOTES DE APERTURA (uno por fila; varias
-- filas del mismo código = lotes separados, por fecha de compra).
-- Si un código ya existe, NO se cambia su precio: solo se agrega el lote.
--
-- revert_import deshace todo mientras ningún lote importado se haya vendido o
-- ajustado: saca el stock con un movimiento "import_revert" y desactiva los
-- productos y frascos creados (nada se borra).
--
-- p_payload:
-- { "file_name": "inventario.csv",
--   "rows": [{ "row": 2, "sku": "L7-001", "name": "...", "brand": "...", "category": "...",
--              "gender": "hombre|mujer|unisex", "size_ml": 100, "quantity": 5, "unit_cost": 1500,
--              "supplier": "...", "purchased_at": "2026-01-15", "retail_price": 3500,
--              "wholesale_price": 2900, "image_url": null }] }

create or replace function private.find_or_create_named(p_table text, p_name text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_base text;
  v_slug text;
  v_n integer := 1;
  v_exists boolean;
begin
  if p_table not in ('brands', 'categories') then
    raise exception 'Tabla no permitida: %', p_table;
  end if;
  if nullif(btrim(coalesce(p_name, '')), '') is null then
    return null;
  end if;
  execute format('select id from public.%I where lower(name) = lower($1) limit 1', p_table)
    into v_id using btrim(p_name);
  if v_id is not null then
    return v_id;
  end if;
  v_base := coalesce(nullif(public.slugify(p_name), ''), p_table);
  v_slug := v_base;
  loop
    execute format('select exists (select 1 from public.%I where slug = $1)', p_table) into v_exists using v_slug;
    exit when not v_exists;
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;
  execute format('insert into public.%I (name, slug) values ($1, $2) returning id', p_table)
    into v_id using btrim(p_name), v_slug;
  return v_id;
end;
$$;

create or replace function public.import_inventory(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job uuid;
  v_row jsonb;
  v_n integer;
  v_sku text;
  v_name text;
  v_size numeric;
  v_qty numeric;
  v_cost numeric;
  v_price numeric;
  v_wholesale numeric;
  v_gender text;
  v_brand uuid;
  v_category uuid;
  v_supplier uuid;
  v_product uuid;
  v_variant uuid;
  v_kind text;
  v_created_here boolean;
  v_slug text;
  v_base text;
  v_i integer;
  v_received timestamptz;
  v_min_qty integer;
  v_lots integer := 0;
  v_units numeric := 0;
  v_products integer := 0;
  v_variants integer := 0;
  v_existing text[] := '{}';
begin
  if not (public.has_permission('gestionar_inventario') and public.has_permission('gestionar_productos')
          and public.has_permission('ver_costos')) then
    raise exception 'Permiso denegado' using errcode = '42501';
  end if;
  if jsonb_typeof(p_payload -> 'rows') <> 'array' or jsonb_array_length(p_payload -> 'rows') = 0 then
    raise exception 'El archivo no tiene filas' using errcode = '22023';
  end if;
  if jsonb_array_length(p_payload -> 'rows') > 5000 then
    raise exception 'Máximo 5,000 filas por importación' using errcode = '22023';
  end if;

  select wholesale_min_qty into v_min_qty from public.store_settings where id = 1;

  insert into public.import_jobs (file_name, row_count)
  values (left(coalesce(nullif(p_payload ->> 'file_name', ''), 'importacion'), 200),
          jsonb_array_length(p_payload -> 'rows'))
  returning id into v_job;

  for v_row in select * from jsonb_array_elements(p_payload -> 'rows') loop
    v_n := coalesce((v_row ->> 'row')::integer, 0);
    v_sku := upper(btrim(coalesce(v_row ->> 'sku', '')));
    v_name := btrim(coalesce(v_row ->> 'name', ''));
    v_size := nullif(v_row ->> 'size_ml', '')::numeric;
    v_qty := coalesce(nullif(v_row ->> 'quantity', '')::numeric, 0);
    v_cost := nullif(v_row ->> 'unit_cost', '')::numeric;
    v_price := nullif(v_row ->> 'retail_price', '')::numeric;
    v_wholesale := nullif(v_row ->> 'wholesale_price', '')::numeric;
    v_gender := coalesce(nullif(lower(btrim(coalesce(v_row ->> 'gender', ''))), ''), 'unisex');
    v_received := coalesce(nullif(v_row ->> 'purchased_at', '')::date::timestamp at time zone 'America/Santo_Domingo', now());

    if v_sku = '' then
      raise exception 'Fila %: falta el código', v_n using errcode = '22023';
    end if;
    if v_qty < 0 or v_qty <> trunc(v_qty) then
      raise exception 'Fila %: la cantidad debe ser un número entero', v_n using errcode = '22023';
    end if;
    if v_qty > 0 and (v_cost is null or v_cost < 0) then
      raise exception 'Fila %: falta el costo unitario', v_n using errcode = '22023';
    end if;

    select id, kind, import_job_id is not distinct from v_job
    into v_variant, v_kind, v_created_here
    from public.product_variants where upper(sku) = v_sku;

    if v_variant is not null then
      if v_kind <> 'bottle' then
        raise exception 'Fila %: % es un decant; importe el frasco madre', v_n, v_sku using errcode = '22023';
      end if;
      if not v_created_here and not (v_sku = any (v_existing)) then
        v_existing := v_existing || v_sku;
      end if;
    else
      if v_name = '' then
        raise exception 'Fila %: falta el nombre', v_n using errcode = '22023';
      end if;
      if v_size is null or v_size <= 0 then
        raise exception 'Fila %: falta el tamaño en ml', v_n using errcode = '22023';
      end if;
      if v_price is null or v_price < 0 then
        raise exception 'Fila %: falta el precio detalle', v_n using errcode = '22023';
      end if;
      if v_gender not in ('hombre', 'mujer', 'unisex') then
        raise exception 'Fila %: género debe ser hombre, mujer o unisex', v_n using errcode = '22023';
      end if;

      v_brand := private.find_or_create_named('brands', v_row ->> 'brand');
      v_category := private.find_or_create_named('categories', v_row ->> 'category');

      -- Mismo nombre y marca = mismo perfume (otra presentación).
      select id into v_product from public.products
      where lower(name) = lower(v_name) and brand_id is not distinct from v_brand
      limit 1;

      if v_product is null then
        v_base := coalesce(nullif(public.slugify(v_name), ''), 'producto');
        v_slug := v_base;
        v_i := 1;
        while exists (select 1 from public.products where slug = v_slug) loop
          v_i := v_i + 1;
          v_slug := v_base || '-' || v_i;
        end loop;
        insert into public.products (slug, name, brand_id, category_id, gender, image_url, import_job_id)
        values (v_slug, v_name, v_brand, v_category, v_gender, nullif(v_row ->> 'image_url', ''), v_job)
        returning id into v_product;
        v_products := v_products + 1;
      end if;

      insert into public.product_variants (product_id, sku, kind, size_ml, retail_price, import_job_id)
      values (v_product, v_sku, 'bottle', v_size, v_price, v_job)
      returning id into v_variant;
      v_variants := v_variants + 1;

      if v_wholesale is not null and v_wholesale >= 0 then
        insert into public.price_tiers (variant_id, min_qty, unit_price)
        values (v_variant, v_min_qty, v_wholesale);
      end if;
    end if;

    if v_qty > 0 then
      v_supplier := null;
      if nullif(btrim(coalesce(v_row ->> 'supplier', '')), '') is not null then
        select id into v_supplier from public.suppliers where lower(name) = lower(btrim(v_row ->> 'supplier'));
        if v_supplier is null then
          insert into public.suppliers (name, currency_code) values (btrim(v_row ->> 'supplier'), 'DOP')
          returning id into v_supplier;
        end if;
      end if;
      perform private.add_lot(
        p_variant => v_variant,
        p_units => v_qty,
        p_unit_cost => v_cost,
        p_source => 'import',
        p_kind => 'import',
        p_received_at => v_received,
        p_supplier => v_supplier,
        p_import_job => v_job,
        p_supplier_unit_cost => v_cost
      );
      v_lots := v_lots + 1;
      v_units := v_units + v_qty;
    end if;
  end loop;

  update public.import_jobs
  set summary = jsonb_build_object(
    'lots', v_lots, 'units', v_units, 'products_created', v_products,
    'variants_created', v_variants, 'existing_skus', to_jsonb(v_existing)
  )
  where id = v_job;

  return jsonb_build_object(
    'job_id', v_job, 'lots', v_lots, 'units', v_units, 'products_created', v_products,
    'variants_created', v_variants, 'existing_skus', to_jsonb(v_existing)
  );
end;
$$;

create or replace function public.revert_import(p_job uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.import_jobs;
  v_used text;
  v_lot record;
  v_lots integer := 0;
begin
  if not (public.has_permission('gestionar_inventario') and public.has_permission('gestionar_productos')) then
    raise exception 'Permiso denegado' using errcode = '42501';
  end if;
  select * into v_job from public.import_jobs where id = p_job for update;
  if v_job.id is null then
    raise exception 'Importación no encontrada' using errcode = '22023';
  end if;
  if v_job.status <> 'imported' then
    raise exception 'Esta importación ya fue deshecha' using errcode = '22023';
  end if;

  perform 1 from public.stock_lots where import_job_id = p_job for update;
  select string_agg(distinct l.code, ', ') into v_used
  from public.stock_lots l
  join public.stock_movements m on m.lot_id = l.id and m.kind <> 'import'
  where l.import_job_id = p_job;
  if v_used is not null then
    raise exception 'No se puede deshacer: los lotes % ya tuvieron ventas o ajustes', v_used using errcode = '22023';
  end if;

  for v_lot in select id, variant_id, remaining_ml from public.stock_lots where import_job_id = p_job and remaining_ml > 0 loop
    update public.stock_lots set remaining_ml = 0 where id = v_lot.id;
    insert into public.stock_movements (lot_id, variant_id, kind, quantity_ml, note, ref_type, ref_id)
    values (v_lot.id, v_lot.variant_id, 'import_revert', -v_lot.remaining_ml, 'Importación deshecha', 'import_job', p_job);
    v_lots := v_lots + 1;
  end loop;

  update public.product_variants set active = false where import_job_id = p_job;
  update public.products set active = false where import_job_id = p_job;
  update public.import_jobs set status = 'reverted', reverted_at = now(), reverted_by = auth.uid() where id = p_job;

  return jsonb_build_object('lots', v_lots);
end;
$$;

revoke execute on function private.find_or_create_named(text, text) from public, anon, authenticated;
revoke execute on function public.import_inventory(jsonb), public.revert_import(uuid) from public, anon, authenticated;
grant execute on function public.import_inventory(jsonb), public.revert_import(uuid) to authenticated;
