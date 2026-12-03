-- 011 · Seguridad: RLS en todas las tablas y privilegios explícitos
--
-- Regla del proyecto: cada tabla nueva (en esta o en futuras migraciones)
--   1) activa RLS,
--   2) revoca todo a anon/authenticated,
--   3) concede solo lo necesario,
--   4) define políticas.
-- service_role (solo en el servidor) salta RLS.

-- 1) RLS activado en todo ---------------------------------------------------
alter table public.branches          enable row level security;
alter table public.roles             enable row level security;
alter table public.permissions       enable row level security;
alter table public.role_permissions  enable row level security;
alter table public.profiles          enable row level security;
alter table public.user_roles        enable row level security;
alter table public.user_permissions  enable row level security;
alter table public.audit_log         enable row level security;
alter table public.store_settings    enable row level security;
alter table public.theme_settings    enable row level security;
alter table public.business_hours    enable row level security;
alter table public.special_days      enable row level security;
alter table public.brands            enable row level security;
alter table public.categories        enable row level security;
alter table public.products          enable row level security;
alter table public.product_variants  enable row level security;
alter table public.price_tiers       enable row level security;
alter table public.rate_limit_hits   enable row level security;
alter table public.customers         enable row level security;
alter table public.orders            enable row level security;
alter table public.order_items       enable row level security;
alter table public.order_events      enable row level security;

-- 2) Privilegios mínimos ----------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

-- Lectura pública (el RLS filtra filas).
grant select on
  public.branches, public.store_settings, public.theme_settings,
  public.business_hours, public.special_days,
  public.brands, public.categories, public.products, public.product_variants,
  public.price_tiers, public.catalog_products
to anon, authenticated;

-- Lectura con sesión.
grant select on
  public.roles, public.permissions, public.role_permissions,
  public.profiles, public.user_roles, public.user_permissions,
  public.audit_log, public.customers, public.orders, public.order_items, public.order_events
to authenticated;

-- Escritura con sesión (el RLS decide quién).
grant insert, update on public.branches to authenticated;
grant insert, delete on public.role_permissions to authenticated;
grant update (full_name, phone, active, branch_id) on public.profiles to authenticated;
grant insert, delete on public.user_roles to authenticated;
grant insert, delete on public.user_permissions to authenticated;
grant update on public.store_settings, public.theme_settings to authenticated;
grant insert, update, delete on public.business_hours, public.special_days to authenticated;
grant insert, update on public.brands, public.categories, public.products, public.product_variants to authenticated;
grant insert, update, delete on public.price_tiers to authenticated;
grant insert, update on public.customers to authenticated;
grant update (status, notes) on public.orders to authenticated;

-- Funciones que usan las políticas y los valores por defecto.
grant execute on function
  public.user_level(uuid), public.current_level(), public.has_role(text),
  public.is_staff(), public.is_admin(), public.is_owner(), public.is_wholesale(),
  public.has_permission(text), public.default_branch_id(), public.slugify(text)
to anon, authenticated;

-- Solo el servidor crea pedidos públicos.
grant execute on function public.create_order(jsonb) to service_role;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;

-- 3) Políticas --------------------------------------------------------------

-- Sucursales
create policy branches_read on public.branches for select using (active or public.is_admin());
create policy branches_insert on public.branches for insert with check (public.is_owner());
create policy branches_update on public.branches for update using (public.is_owner()) with check (public.is_owner());

-- Roles y permisos (catálogos fijos)
create policy roles_read on public.roles for select to authenticated using (true);
create policy permissions_read on public.permissions for select to authenticated using (true);
create policy role_permissions_read on public.role_permissions for select to authenticated using (public.is_staff());
create policy role_permissions_insert on public.role_permissions for insert to authenticated with check (public.is_owner());
create policy role_permissions_delete on public.role_permissions for delete to authenticated using (public.is_owner());

-- Perfiles
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin() or public.has_permission('gestionar_usuarios'));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- Roles de usuario: solo el propietario toca admin/owner.
create policy user_roles_read on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_admin() or public.has_permission('gestionar_usuarios'));
create policy user_roles_insert on public.user_roles for insert to authenticated
  with check (
    public.is_owner()
    or (public.has_permission('gestionar_usuarios')
        and role_code in ('customer', 'wholesale', 'cashier')
        and public.user_level(user_id) < 40)
  );
create policy user_roles_delete on public.user_roles for delete to authenticated
  using (
    public.is_owner()
    or (public.has_permission('gestionar_usuarios')
        and role_code in ('customer', 'wholesale', 'cashier')
        and public.user_level(user_id) < 40)
  );

create policy user_permissions_read on public.user_permissions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy user_permissions_insert on public.user_permissions for insert to authenticated
  with check (public.is_owner() or (public.has_permission('gestionar_usuarios') and public.user_level(user_id) < 40));
create policy user_permissions_delete on public.user_permissions for delete to authenticated
  using (public.is_owner() or (public.has_permission('gestionar_usuarios') and public.user_level(user_id) < 40));

-- Auditoría: solo lectura para administración.
create policy audit_log_read on public.audit_log for select to authenticated using (public.is_admin());

-- Configuración y marca
create policy store_settings_read on public.store_settings for select using (true);
create policy store_settings_update on public.store_settings for update to authenticated
  using (public.has_permission('gestionar_tienda')) with check (public.has_permission('gestionar_tienda'));

create policy theme_settings_read on public.theme_settings for select using (true);
create policy theme_settings_update on public.theme_settings for update to authenticated
  using (public.has_permission('gestionar_tienda')) with check (public.has_permission('gestionar_tienda'));

create policy business_hours_read on public.business_hours for select using (true);
create policy business_hours_write on public.business_hours for all to authenticated
  using (public.has_permission('gestionar_tienda')) with check (public.has_permission('gestionar_tienda'));

create policy special_days_read on public.special_days for select using (true);
create policy special_days_write on public.special_days for all to authenticated
  using (public.has_permission('gestionar_tienda')) with check (public.has_permission('gestionar_tienda'));

-- Catálogo
create policy brands_read on public.brands for select
  using (active or public.is_staff());
create policy brands_insert on public.brands for insert to authenticated
  with check (public.has_permission('gestionar_productos'));
create policy brands_update on public.brands for update to authenticated
  using (public.has_permission('gestionar_productos')) with check (public.has_permission('gestionar_productos'));

create policy categories_read on public.categories for select
  using (active or public.is_staff());
create policy categories_insert on public.categories for insert to authenticated
  with check (public.has_permission('gestionar_productos'));
create policy categories_update on public.categories for update to authenticated
  using (public.has_permission('gestionar_productos')) with check (public.has_permission('gestionar_productos'));

create policy products_read on public.products for select
  using (active or public.is_staff());
create policy products_insert on public.products for insert to authenticated
  with check (public.has_permission('gestionar_productos'));
create policy products_update on public.products for update to authenticated
  using (public.has_permission('gestionar_productos')) with check (public.has_permission('gestionar_productos'));

create policy product_variants_read on public.product_variants for select
  using (
    public.is_staff()
    or (active and exists (select 1 from public.products p where p.id = product_id and p.active))
  );
create policy product_variants_insert on public.product_variants for insert to authenticated
  with check (public.has_permission('gestionar_productos'));
create policy product_variants_update on public.product_variants for update to authenticated
  using (public.has_permission('gestionar_productos')) with check (public.has_permission('gestionar_productos'));

-- Precios mayoristas: solo mayoristas aprobados y personal interno,
-- salvo que el dueño los haga públicos en store_settings.
create policy price_tiers_read on public.price_tiers for select
  using (
    public.is_wholesale()
    or exists (select 1 from public.store_settings s where s.id = 1 and s.wholesale_public)
  );
create policy price_tiers_write on public.price_tiers for all to authenticated
  using (public.has_permission('editar_precios')) with check (public.has_permission('editar_precios'));

-- rate_limit_hits: sin políticas = nadie desde el cliente.

-- Clientes y pedidos
create policy customers_read on public.customers for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_permission('gestionar_pedidos')
    or public.has_permission('usar_pos')
  );
create policy customers_insert on public.customers for insert to authenticated
  with check (public.has_permission('gestionar_pedidos') or public.has_permission('usar_pos'));
create policy customers_update on public.customers for update to authenticated
  using (public.has_permission('gestionar_pedidos') or public.has_permission('usar_pos'))
  with check (public.has_permission('gestionar_pedidos') or public.has_permission('usar_pos'));

create policy orders_read on public.orders for select to authenticated
  using (user_id = auth.uid() or public.has_permission('gestionar_pedidos'));
create policy orders_update on public.orders for update to authenticated
  using (public.has_permission('gestionar_pedidos')) with check (public.has_permission('gestionar_pedidos'));

create policy order_items_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));
create policy order_events_read on public.order_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

-- 4) Reglas por columna que RLS no expresa --------------------------------------

-- Cambiar un precio exige el permiso editar_precios (además de gestionar_productos).
create or replace function public.guard_variant_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and (new.retail_price is distinct from old.retail_price
          or new.compare_at_price is distinct from old.compare_at_price)
     and not public.has_permission('editar_precios') then
    raise exception 'Se requiere el permiso editar_precios' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger product_variants_price_guard before update on public.product_variants
  for each row execute function public.guard_variant_price();
