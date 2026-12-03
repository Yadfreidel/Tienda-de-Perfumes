-- 001 · Extensiones y utilidades comunes
-- Convención del proyecto:
--   * Dinero y mililitros en numeric (nunca float).
--   * Fechas en timestamptz (UTC); se muestran en America/Santo_Domingo.
--   * RLS activado en todas las tablas; privilegios explícitos por tabla
--     (ver 20261203000010_rls_policies.sql).

create extension if not exists pg_trgm with schema extensions;

-- Mantiene updated_at al día en cada UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Convierte un texto en slug simple (a-z, 0-9 y guiones).
create or replace function public.slugify(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(both '-' from regexp_replace(
    lower(translate(p_text,
      'áéíóúüñÁÉÍÓÚÜÑàèìòùÀÈÌÒÙ',
      'aeiouunAEIOUUNaeiouAEIOU')),
    '[^a-z0-9]+', '-', 'g'));
$$;
