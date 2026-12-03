-- 005 · Configuración del negocio (fila única)
-- Todo lo que el dueño puede cambiar sin tocar código.

create table public.store_settings (
  id smallint primary key default 1 check (id = 1),
  business_name text not null default 'Limen 7 Fragrances',
  slogan text default 'The Art of Presence.',
  description text,
  rnc text,
  phone text,
  email text,
  -- Número que recibe los pedidos, solo dígitos con código de país (ej. 18095550000).
  whatsapp_number text not null default '18090000000'
    check (whatsapp_number ~ '^[0-9]{8,15}$'),
  address text,
  directions text,
  map_url text,
  latitude numeric(9, 6),
  longitude numeric(9, 6),
  store_photos text[] not null default '{}',
  -- { instagram, facebook, tiktok, youtube, x, whatsapp, website }
  social_links jsonb not null default '{}'::jsonb check (jsonb_typeof(social_links) = 'object'),

  currency_code text not null default 'DOP',
  currency_symbol text not null default 'RD$',
  timezone text not null default 'America/Santo_Domingo',

  -- Mayoreo
  wholesale_min_qty integer not null default 6 check (wholesale_min_qty > 0),
  wholesale_public boolean not null default false,

  -- Horario: 'auto' sigue el horario; 'open'/'closed' lo fuerzan.
  manual_override text not null default 'auto' check (manual_override in ('auto', 'open', 'closed')),
  allow_scheduled_orders boolean not null default false,

  -- Entregas y pagos
  pickup_enabled boolean not null default true,
  delivery_enabled boolean not null default true,
  -- [{ "name": "Santo Domingo", "cost": 250 }]
  shipping_zones jsonb not null default '[]'::jsonb check (jsonb_typeof(shipping_zones) = 'array'),
  free_shipping_over numeric(12, 2) check (free_shipping_over is null or free_shipping_over >= 0),
  -- ["Efectivo", "Transferencia", ...]
  payment_methods jsonb not null default '[]'::jsonb check (jsonb_typeof(payment_methods) = 'array'),
  -- [{ "bank": "...", "holder": "...", "number": "...", "type": "Ahorros" }]
  bank_accounts jsonb not null default '[]'::jsonb check (jsonb_typeof(bank_accounts) = 'array'),

  -- Contenido
  announcement text,
  hero_title text,
  hero_subtitle text,

  -- Políticas
  policy_returns text,
  policy_warranty text,
  policy_privacy text,
  policy_terms text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger store_settings_updated_at before update on public.store_settings
  for each row execute function public.set_updated_at();
create trigger audit_store_settings after update on public.store_settings
  for each row execute function public.audit_trigger();

insert into public.store_settings (id) values (1);
