-- 006 · Marca y apariencia (fila única)
-- Los colores se aplican como variables CSS en toda la app.

create table public.theme_settings (
  id smallint primary key default 1 check (id = 1),
  preset text not null default 'negro-plata',
  mode text not null default 'dark' check (mode in ('dark', 'light')),
  -- Claves: background, foreground, card, primary, primaryForeground,
  -- secondary, secondaryForeground, muted, mutedForeground, accent, border,
  -- destructive, success, warning. Valores en hex (#rrggbb).
  colors jsonb not null default '{}'::jsonb check (jsonb_typeof(colors) = 'object'),
  -- Degradado opcional para botones principales: { "from": "#..", "to": "#..", "angle": 135 }
  button_gradient jsonb check (button_gradient is null or jsonb_typeof(button_gradient) = 'object'),
  button_style text not null default 'rounded' check (button_style in ('rounded', 'square', 'pill', 'outline')),
  font_heading text not null default 'cinzel',
  font_body text not null default 'inter',
  logo_url text,
  logo_dark_url text,
  favicon_url text,
  hero_image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger theme_settings_updated_at before update on public.theme_settings
  for each row execute function public.set_updated_at();
create trigger audit_theme_settings after update on public.theme_settings
  for each row execute function public.audit_trigger();

insert into public.theme_settings (id, colors) values (1, '{
  "background": "#0a0a0b",
  "foreground": "#ececee",
  "card": "#141416",
  "primary": "#c9ccd1",
  "primaryForeground": "#0a0a0b",
  "secondary": "#232327",
  "secondaryForeground": "#ececee",
  "muted": "#1c1c1f",
  "mutedForeground": "#a1a1aa",
  "accent": "#26262b",
  "border": "#2e2e33",
  "destructive": "#ef4444",
  "success": "#22c55e",
  "warning": "#f59e0b"
}'::jsonb);
