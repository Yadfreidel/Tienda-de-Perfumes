-- 007 · Horario, feriados y cierres especiales
-- La regla de abierto/cerrado vive en una sola función de TypeScript
-- (src/features/horario/store-status.ts); aquí solo se guardan los datos.

create table public.business_hours (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  weekday smallint not null check (weekday between 0 and 6), -- 0 = domingo
  opens_at time not null,
  closes_at time not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Un turno no cruza la medianoche: 22:00–02:00 se guarda como dos turnos.
  -- 24:00 está permitido como cierre.
  check (closes_at > opens_at)
);

create index business_hours_branch_day_idx on public.business_hours (branch_id, weekday);

create table public.special_days (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches (id) default public.default_branch_id(),
  date date not null,
  label text not null,
  -- closed = true: cerrado todo el día. Si es false, se usan los turnos.
  closed boolean not null default true,
  -- [{ "opens": "10:00", "closes": "14:00" }]
  shifts jsonb not null default '[]'::jsonb check (jsonb_typeof(shifts) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, date)
);

create trigger business_hours_updated_at before update on public.business_hours
  for each row execute function public.set_updated_at();
create trigger special_days_updated_at before update on public.special_days
  for each row execute function public.set_updated_at();
