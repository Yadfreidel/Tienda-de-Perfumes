-- 002 · Sucursales
-- Desde el inicio todo lo operativo lleva branch_id. Hoy hay una sola sucursal.

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  address text,
  phone text,
  is_default boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Solo puede existir una sucursal por defecto.
create unique index branches_one_default on public.branches (is_default) where is_default;

create trigger branches_updated_at before update on public.branches
  for each row execute function public.set_updated_at();

insert into public.branches (code, name, is_default)
values ('principal', 'Tienda principal', true);

-- Sucursal por defecto, usada como valor inicial de branch_id.
create or replace function public.default_branch_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.branches where is_default limit 1;
$$;
