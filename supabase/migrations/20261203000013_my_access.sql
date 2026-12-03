-- 013 · Acceso del usuario actual en una sola llamada (para la interfaz).
-- La interfaz lo usa para mostrar u ocultar menús; la seguridad real sigue
-- estando en las políticas RLS.

create or replace function public.my_access()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null then
    jsonb_build_object('level', 0, 'roles', '[]'::jsonb, 'permissions', '[]'::jsonb, 'active', false)
  else
    jsonb_build_object(
      'level', public.current_level(),
      'active', coalesce((select active from public.profiles where id = auth.uid()), false),
      'roles', coalesce((select jsonb_agg(role_code order by role_code)
                         from public.user_roles where user_id = auth.uid()), '[]'::jsonb),
      'permissions', coalesce((
        select jsonb_agg(code order by code)
        from public.permissions p
        where public.has_permission(p.code)
      ), '[]'::jsonb)
    )
  end;
$$;

grant execute on function public.my_access() to authenticated;
