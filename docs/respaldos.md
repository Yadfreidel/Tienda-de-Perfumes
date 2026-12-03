# Respaldos y recuperación

## Lo que hace Supabase

- **Plan Free:** no incluye respaldos que se puedan descargar. Haz tú los respaldos manuales de abajo.
- **Plan Pro:** respaldo diario automático, con 7 días de retención.
  Para restaurar a un momento exacto (PITR) hay que contratar ese complemento.
  Se restaura en Dashboard → Database → Backups.

## Respaldo manual (recomendado antes de cada cambio grande)

```bash
npx supabase db dump --linked -f respaldos/esquema.sql
npx supabase db dump --linked --data-only -f respaldos/datos.sql
npx supabase db dump --linked --role-only -f respaldos/roles.sql
```

Guarda la carpeta `respaldos/` fuera del repositorio, por ejemplo en un disco o una nube privada. Contiene datos de
clientes.

**Storage** (logos, imágenes de productos): descárgalos desde Dashboard → Storage o con la API.
La base guarda solo las URL.

## Restaurar en un proyecto nuevo

1. Crea el proyecto y enlázalo: `npx supabase link --project-ref <ref>`.
2. Aplica las migraciones: `npx supabase db push`.
3. Carga los datos: `psql "<cadena de conexión>" -f respaldos/datos.sql`.
4. Vuelve a subir los archivos de Storage, con las mismas rutas.
5. Actualiza `.env.local` y las variables en Vercel.

## Reglas

- Nunca edites tablas desde el editor de Supabase en producción. Todo cambio va en una migración nueva dentro de
  `supabase/migrations`.
- Antes de `db push` a producción, haz un respaldo manual.
