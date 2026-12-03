-- 003 · Acceso: perfiles, roles, permisos finos
-- Niveles: customer 10 · wholesale 20 · cashier 30 · admin 40 · owner 50.
-- Las funciones de verificación son SECURITY DEFINER para que las políticas
-- RLS puedan usarlas sin recursión.

create table public.roles (
  code text primary key,
  name text not null,
  level smallint not null unique,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.permissions (
  code text primary key,
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.role_permissions (
  role_code text not null references public.roles (code) on delete cascade,
  permission_code text not null references public.permissions (code) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (role_code, permission_code)
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  phone text,
  active boolean not null default true,
  branch_id uuid references public.branches (id) default public.default_branch_id(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role_code text not null references public.roles (code),
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, role_code)
);
create index user_roles_role_idx on public.user_roles (role_code);

-- Permisos otorgados a una persona concreta, además de los de su rol
-- (ej.: un cajero con permiso de dar descuentos).
create table public.user_permissions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  permission_code text not null references public.permissions (code) on delete cascade,
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, permission_code)
);

create trigger roles_updated_at before update on public.roles
  for each row execute function public.set_updated_at();
create trigger permissions_updated_at before update on public.permissions
  for each row execute function public.set_updated_at();
create trigger role_permissions_updated_at before update on public.role_permissions
  for each row execute function public.set_updated_at();
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger user_roles_updated_at before update on public.user_roles
  for each row execute function public.set_updated_at();
create trigger user_permissions_updated_at before update on public.user_permissions
  for each row execute function public.set_updated_at();

-- Datos base ---------------------------------------------------------------

insert into public.roles (code, name, level, description) values
  ('customer',  'Cliente',            10, 'Cliente detalle con cuenta'),
  ('wholesale', 'Cliente mayorista',  20, 'Mayorista aprobado: ve precios por escala'),
  ('cashier',   'Vendedor / cajero',  30, 'Punto de venta y pedidos'),
  ('admin',     'Administrador',      40, 'Inventario, precios, pedidos, reportes'),
  ('owner',     'Propietario',        50, 'Acceso total; único que gestiona administradores');

insert into public.permissions (code, name) values
  ('usar_pos',              'Usar el punto de venta'),
  ('gestionar_pedidos',     'Atender y cambiar estado de pedidos'),
  ('dar_descuentos',        'Aplicar descuentos'),
  ('anular_facturas',       'Anular facturas'),
  ('editar_precios',        'Editar precios'),
  ('ver_costos',            'Ver costos y ganancias'),
  ('gestionar_productos',   'Crear y editar productos'),
  ('gestionar_inventario',  'Gestionar inventario y compras'),
  ('gestionar_usuarios',    'Gestionar usuarios no administradores'),
  ('gestionar_tienda',      'Configurar tienda, marca, horario'),
  ('ver_reportes',          'Ver reportes');

insert into public.role_permissions (role_code, permission_code)
select 'cashier', code from public.permissions
where code in ('usar_pos', 'gestionar_pedidos');

insert into public.role_permissions (role_code, permission_code)
select 'admin', code from public.permissions;

-- Funciones de verificación -------------------------------------------------

-- Nivel máximo de un usuario (0 si no existe o está desactivado).
create or replace function public.user_level(p_user_id uuid)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(max(r.level), 0)::smallint
  from public.user_roles ur
  join public.roles r on r.code = ur.role_code
  join public.profiles p on p.id = ur.user_id
  where ur.user_id = p_user_id and p.active;
$$;

create or replace function public.current_level()
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null then 0::smallint
              else public.user_level(auth.uid()) end;
$$;

create or replace function public.has_role(p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = auth.uid() and ur.role_code = p_role and p.active
  );
$$;

create or replace function public.is_staff()
returns boolean language sql stable set search_path = ''
as $$ select public.current_level() >= 30; $$;

create or replace function public.is_admin()
returns boolean language sql stable set search_path = ''
as $$ select public.current_level() >= 40; $$;

create or replace function public.is_owner()
returns boolean language sql stable set search_path = ''
as $$ select public.current_level() >= 50; $$;

-- Mayorista aprobado o personal interno.
create or replace function public.is_wholesale()
returns boolean language sql stable set search_path = ''
as $$ select public.has_role('wholesale') or public.current_level() >= 30; $$;

-- Permiso fino: propietario siempre; si no, por rol o por concesión personal.
create or replace function public.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_level() >= 50
    or (public.current_level() > 0 and (
      exists (
        select 1 from public.user_roles ur
        join public.role_permissions rp on rp.role_code = ur.role_code
        where ur.user_id = auth.uid() and rp.permission_code = p_permission
      )
      or exists (
        select 1 from public.user_permissions up
        where up.user_id = auth.uid() and up.permission_code = p_permission
      )
    ));
$$;

-- Alta automática: perfil + rol cliente al registrarse.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'phone', '')
  );
  insert into public.user_roles (user_id, role_code) values (new.id, 'customer');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Reglas que RLS no puede expresar sola --------------------------------------

-- Un usuario puede editar su nombre y teléfono, pero no activarse/desactivarse
-- ni cambiar su correo o sucursal. Desactivar a un admin requiere propietario.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Llamadas de servidor (service_role / sin JWT de usuario) quedan libres.
  if auth.uid() is null then
    return new;
  end if;

  if new.email is distinct from old.email then
    raise exception 'No se puede cambiar el correo desde aquí' using errcode = '42501';
  end if;

  if new.active is distinct from old.active or new.branch_id is distinct from old.branch_id then
    if not public.is_admin() then
      raise exception 'Permiso denegado' using errcode = '42501';
    end if;
    if public.user_level(old.id) >= 40 and not public.is_owner() then
      raise exception 'Solo el propietario puede desactivar administradores' using errcode = '42501';
    end if;
    if old.id = auth.uid() and new.active = false then
      raise exception 'No puedes desactivar tu propia cuenta' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Nunca dejar el sistema sin propietario.
create or replace function public.guard_last_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role_code = 'owner' and not exists (
    select 1 from public.user_roles
    where role_code = 'owner' and user_id <> old.user_id
  ) then
    raise exception 'Debe existir al menos un propietario' using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger user_roles_last_owner before delete on public.user_roles
  for each row execute function public.guard_last_owner();
