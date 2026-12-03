-- 004 · Auditoría
-- Guarda quién, cuándo y qué cambió. Solo se agregan filas (el trigger corre
-- como SECURITY DEFINER; ningún rol de cliente puede insertar/editar/borrar).

create table public.audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name text not null,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  branch_id uuid references public.branches (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index audit_log_occurred_idx on public.audit_log (occurred_at desc);
create index audit_log_table_record_idx on public.audit_log (table_name, record_id);
create index audit_log_actor_idx on public.audit_log (actor_id);

create or replace function public.audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_id text;
begin
  -- En UPDATE solo se registra si algo cambió además de updated_at.
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then
    return new;
  end if;

  v_id := coalesce(
    v_row ->> 'id',
    concat_ws(':', v_row ->> 'user_id', v_row ->> 'role_code', v_row ->> 'permission_code')
  );

  insert into public.audit_log (actor_id, action, table_name, record_id, old_data, new_data, branch_id)
  values (
    auth.uid(),
    tg_op,
    tg_table_name,
    v_id,
    v_old,
    v_new,
    nullif(v_row ->> 'branch_id', '')::uuid
  );

  return coalesce(new, old);
end;
$$;

-- Cambios de permisos y estado de usuarios.
create trigger audit_user_roles after insert or update or delete on public.user_roles
  for each row execute function public.audit_trigger();
create trigger audit_user_permissions after insert or update or delete on public.user_permissions
  for each row execute function public.audit_trigger();
create trigger audit_role_permissions after insert or update or delete on public.role_permissions
  for each row execute function public.audit_trigger();
create trigger audit_profiles after update on public.profiles
  for each row execute function public.audit_trigger();
