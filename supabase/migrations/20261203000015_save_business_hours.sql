-- 015 · Guardar el horario completo (turnos semanales + días especiales) en una
-- sola transacción. SECURITY INVOKER: RLS exige gestionar_tienda.
--
-- p_hours:
-- { "weekly":  [{ "weekday": 1, "opens_at": "09:00", "closes_at": "13:00" }, ...],
--   "special": [{ "date": "2026-12-25", "label": "Navidad", "closed": true, "shifts": [] }, ...] }

create or replace function public.save_business_hours(p_hours jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_branch uuid := public.default_branch_id();
begin
  if not public.has_permission('gestionar_tienda') then
    raise exception 'Permiso denegado' using errcode = '42501';
  end if;

  delete from public.business_hours where branch_id = v_branch;
  insert into public.business_hours (branch_id, weekday, opens_at, closes_at)
  select v_branch, (e ->> 'weekday')::smallint, (e ->> 'opens_at')::time, (e ->> 'closes_at')::time
  from jsonb_array_elements(coalesce(p_hours -> 'weekly', '[]'::jsonb)) e;

  delete from public.special_days where branch_id = v_branch;
  insert into public.special_days (branch_id, date, label, closed, shifts)
  select v_branch,
         (e ->> 'date')::date,
         e ->> 'label',
         coalesce((e ->> 'closed')::boolean, true),
         coalesce(e -> 'shifts', '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_hours -> 'special', '[]'::jsonb)) e;
end;
$$;

revoke execute on function public.save_business_hours(jsonb) from public, anon;
grant execute on function public.save_business_hours(jsonb) to authenticated;
