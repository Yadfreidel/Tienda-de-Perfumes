/**
 * Banco de pruebas de base de datos con PGlite (PostgreSQL real en WASM).
 *
 * Imita lo mínimo de Supabase (esquemas auth y storage, roles anon /
 * authenticated / service_role, auth.uid()) para correr TODAS las migraciones
 * y el seed tal cual, y luego probar RLS actuando como cada rol.
 * No reemplaza las pruebas contra Supabase real (tests/integration), pero
 * corre en segundos, sin credenciales, en cada cambio y en CI.
 */
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");
const SEED_FILE = join(ROOT, "supabase", "seed.sql");

const SUPABASE_SHIM = /* sql */ `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;

  create schema extensions;
  create schema auth;
  create schema storage;
  grant usage on schema public, extensions, auth, storage to anon, authenticated, service_role;

  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text unique,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );

  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid
  );
  alter table storage.objects enable row level security;
  grant all on storage.objects, storage.buckets to anon, authenticated, service_role;

  create publication supabase_realtime;

  -- Igual que Supabase: privilegios por defecto amplios; las migraciones los recortan.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

export type Role = "anon" | "customer" | "wholesale" | "cashier" | "admin" | "owner";

export const TEST_USERS: Record<Exclude<Role, "anon">, string> = {
  customer: "00000000-0000-4000-8000-000000000010",
  wholesale: "00000000-0000-4000-8000-000000000020",
  cashier: "00000000-0000-4000-8000-000000000030",
  admin: "00000000-0000-4000-8000-000000000040",
  owner: "00000000-0000-4000-8000-000000000050",
};

export async function createTestDb(options: { seed?: boolean } = {}): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pg_trgm } });
  await db.exec(SUPABASE_SHIM);

  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
    try {
      await db.exec(sql);
    } catch (error) {
      throw new Error(`Falló la migración ${file}: ${(error as Error).message}`);
    }
  }

  if (options.seed !== false) {
    await db.exec(readFileSync(SEED_FILE, "utf8"));
  }

  // Un usuario por rol (el trigger le da 'customer'; se agrega el rol real).
  for (const [role, id] of Object.entries(TEST_USERS)) {
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
      id,
      `${role}@test.local`,
      JSON.stringify({ full_name: `Prueba ${role}` }),
    ]);
    if (role !== "customer") {
      await db.query(`insert into public.user_roles (user_id, role_code) values ($1, $2)`, [id, role]);
    }
  }
  return db;
}

/**
 * Ejecuta fn como el rol indicado, dentro de una transacción que siempre se
 * revierte (cada prueba deja la base igual).
 */
export async function as<T>(
  db: PGlite,
  role: Role | "service" | "postgres",
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  let result: T | undefined;
  let failure: unknown;
  await db
    .transaction(async (tx) => {
      if (role === "postgres") {
        // Dueño de la base: para llamar funciones internas (esquema private).
      } else if (role === "service") {
        await tx.exec(`set local role service_role`);
      } else if (role === "anon") {
        await tx.exec(`set local role anon`);
      } else {
        await tx.exec(`set local role authenticated`);
        await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [TEST_USERS[role]]);
      }
      try {
        result = await fn(tx);
      } catch (error) {
        failure = error;
      }
      await tx.rollback();
    })
    .catch(() => undefined);
  if (failure) throw failure;
  return result as T;
}

/** Devuelve el mensaje de error de una consulta, o null si no falló. */
export async function errorOf(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

/** Cambia de usuario dentro de una transacción abierta con as(db, "postgres", …). */
export async function become(tx: Transaction, role: Exclude<Role, "anon"> | "postgres" | "anon") {
  await tx.exec(`reset role`);
  if (role === "postgres") {
    await tx.query(`select set_config('request.jwt.claim.sub', '', true)`);
    return;
  }
  if (role === "anon") {
    await tx.query(`select set_config('request.jwt.claim.sub', '', true)`);
    await tx.exec(`set local role anon`);
    return;
  }
  await tx.exec(`set local role authenticated`);
  await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [TEST_USERS[role]]);
}
