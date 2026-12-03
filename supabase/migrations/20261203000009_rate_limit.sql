-- 009 · Límite de intentos para formularios públicos (pedidos, registro mayorista…)
-- Solo lo usan funciones SECURITY DEFINER; ningún cliente lo lee ni escribe.

create table public.rate_limit_hits (
  id bigint generated always as identity primary key,
  key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index rate_limit_hits_key_idx on public.rate_limit_hits (key, created_at desc);

-- Registra un intento y devuelve false si se superó el máximo en la ventana.
-- Limpia de paso los registros de más de un día.
create or replace function public.hit_rate_limit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from public.rate_limit_hits where created_at < now() - interval '1 day';

  select count(*) into v_count
  from public.rate_limit_hits
  where key = p_key and created_at > now() - make_interval(secs => p_window_seconds);

  if v_count >= p_max then
    return false;
  end if;

  insert into public.rate_limit_hits (key) values (p_key);
  return true;
end;
$$;
