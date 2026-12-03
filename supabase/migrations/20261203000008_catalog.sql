-- 008 · Catálogo: marcas, categorías, productos, variantes y escalas mayoristas
-- Los costos NO viven aquí (llegan en la Fase 2 con stock_lots), así que estas
-- tablas pueden leerse en público sin exponer información interna.
-- Los precios mayoristas viven aparte en price_tiers, con RLS restringido.

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  logo_url text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Familias de producto: Árabes, Diseñador, Nicho… (el género va en products.gender).
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  brand_id uuid references public.brands (id),
  category_id uuid references public.categories (id),
  gender text not null default 'unisex' check (gender in ('hombre', 'mujer', 'unisex')),
  concentration text, -- EDP, EDT, Parfum, Extrait…
  description text,
  notes_top text[] not null default '{}',
  notes_heart text[] not null default '{}',
  notes_base text[] not null default '{}',
  image_url text,
  gallery text[] not null default '{}',
  featured boolean not null default false,
  -- Unidades pedidas (se suma al crear pedidos). Sirve para "más vendido".
  sold_count integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index products_brand_idx on public.products (brand_id);
create index products_category_idx on public.products (category_id);
create index products_active_idx on public.products (active, created_at desc);
create index products_name_trgm_idx on public.products using gin (name extensions.gin_trgm_ops);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  sku text not null unique,
  barcode text unique,
  kind text not null default 'bottle' check (kind in ('bottle', 'decant')),
  size_ml numeric(8, 2) not null check (size_ml > 0),
  retail_price numeric(12, 2) not null check (retail_price >= 0),
  -- Precio anterior para mostrar ofertas (opcional).
  compare_at_price numeric(12, 2) check (compare_at_price is null or compare_at_price >= 0),
  -- Para decants: el frasco del que se descuentan los ml (Fase 2/3).
  source_variant_id uuid references public.product_variants (id),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'decant' or source_variant_id is null)
);

create index product_variants_product_idx on public.product_variants (product_id);
create index product_variants_barcode_idx on public.product_variants (barcode);

-- Escalas de precio mayorista por variante (ej. 6–11, 12–23, 24+).
create table public.price_tiers (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id),
  min_qty integer not null check (min_qty > 0),
  max_qty integer check (max_qty is null or max_qty >= min_qty),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (variant_id, min_qty)
);

create index price_tiers_variant_idx on public.price_tiers (variant_id);

create trigger brands_updated_at before update on public.brands
  for each row execute function public.set_updated_at();
create trigger categories_updated_at before update on public.categories
  for each row execute function public.set_updated_at();
create trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();
create trigger product_variants_updated_at before update on public.product_variants
  for each row execute function public.set_updated_at();
create trigger price_tiers_updated_at before update on public.price_tiers
  for each row execute function public.set_updated_at();

-- Cambios de precio quedan auditados.
create trigger audit_product_variants after insert or update on public.product_variants
  for each row execute function public.audit_trigger();
create trigger audit_price_tiers after insert or update or delete on public.price_tiers
  for each row execute function public.audit_trigger();
create trigger audit_products after update on public.products
  for each row execute function public.audit_trigger();

-- Nada se borra: productos y variantes se desactivan.
create or replace function public.prevent_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'No se permite borrar en %; desactive el registro', tg_table_name
    using errcode = '42501';
end;
$$;

create trigger products_no_delete before delete on public.products
  for each row execute function public.prevent_delete();
create trigger product_variants_no_delete before delete on public.product_variants
  for each row execute function public.prevent_delete();

-- Vista del catálogo al detalle. security_invoker: respeta el RLS de quien
-- consulta. No incluye precios mayoristas ni costos.
create view public.catalog_products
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
    array_to_string(p.notes_top || p.notes_heart || p.notes_base, ' '))) as search_text
from public.products p
left join public.brands b on b.id = p.brand_id
left join public.categories c on c.id = p.category_id
join lateral (
  select
    min(pv.retail_price) as min_price,
    max(pv.size_ml) as max_size_ml,
    bool_or(pv.kind = 'decant') as has_decants,
    jsonb_agg(jsonb_build_object(
      'id', pv.id,
      'sku', pv.sku,
      'kind', pv.kind,
      'size_ml', pv.size_ml,
      'retail_price', pv.retail_price,
      'compare_at_price', pv.compare_at_price
    ) order by pv.kind, pv.sort_order, pv.size_ml desc) as variants
  from public.product_variants pv
  where pv.product_id = p.id and pv.active
) v on v.variants is not null
where p.active;
