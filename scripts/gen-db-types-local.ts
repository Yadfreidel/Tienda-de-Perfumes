/**
 * Genera src/lib/supabase/database.types.ts desde las migraciones, sin
 * conexión a Supabase (usa PGlite). Mismo formato que `supabase gen types`.
 *
 * Uso: npm run db:types:local
 * Con proyecto enlazado, preferir: npm run db:types  (generador oficial).
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createTestDb } from "../tests/db/harness";

const PG_TO_TS: Record<string, string> = {
  uuid: "string",
  text: "string",
  citext: "string",
  varchar: "string",
  bpchar: "string",
  date: "string",
  time: "string",
  timetz: "string",
  timestamp: "string",
  timestamptz: "string",
  interval: "string",
  numeric: "number",
  int2: "number",
  int4: "number",
  int8: "number",
  float4: "number",
  float8: "number",
  bool: "boolean",
  json: "Json",
  jsonb: "Json",
  void: "undefined",
};

function tsType(udt: string): string {
  if (udt.startsWith("_")) return `${tsType(udt.slice(1))}[]`;
  return PG_TO_TS[udt] ?? "unknown";
}

async function main() {
  const db = await createTestDb({ seed: false });

  const cols = await db.query<{
    table_name: string;
    column_name: string;
    udt_name: string;
    is_nullable: "YES" | "NO";
    column_default: string | null;
    is_identity: "YES" | "NO";
    is_generated: string;
    table_type: string;
  }>(`
    select c.table_name, c.column_name, c.udt_name, c.is_nullable, c.column_default,
           c.is_identity, c.is_generated, t.table_type
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public'
    order by c.table_name, c.ordinal_position`);

  const fks = await db.query<{
    constraint_name: string;
    table_name: string;
    columns: string[];
    ref_table: string;
    ref_columns: string[];
    one_to_one: boolean;
  }>(`
    select con.conname as constraint_name,
           rel.relname as table_name,
           array(select a.attname from unnest(con.conkey) k
                 join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k) as columns,
           ref.relname as ref_table,
           array(select a.attname from unnest(con.confkey) k
                 join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k) as ref_columns,
           exists (
             select 1 from pg_index i
             where i.indrelid = con.conrelid and i.indisunique
               and (select array_agg(x order by x) from unnest(i.indkey::int2[]) x)
                 = (select array_agg(x order by x) from unnest(con.conkey) x)
           ) as one_to_one
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace n on n.oid = rel.relnamespace
    join pg_class ref on ref.oid = con.confrelid
    join pg_namespace rn on rn.oid = ref.relnamespace
    where con.contype = 'f' and n.nspname = 'public' and rn.nspname = 'public'
    order by con.conname`);

  const fns = await db.query<{
    name: string;
    arg_names: string[] | null;
    arg_types: string[];
    returns: string;
    returns_set: boolean;
    defaults: number;
  }>(`
    select p.proname as name,
           p.proargnames as arg_names,
           array(
             select t.typname
             from unnest(p.proargtypes::oid[]) with ordinality a(oid, pos)
             join pg_type t on t.oid = a.oid
             order by a.pos
           ) as arg_types,
           p.pronargdefaults::int as defaults,
           rt.typname as returns,
           p.proretset as returns_set
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_type rt on rt.oid = p.prorettype
    where n.nspname = 'public' and rt.typname <> 'trigger' and p.prokind = 'f'
    order by p.proname`);

  const tables = new Map<string, typeof cols.rows>();
  const kinds = new Map<string, string>();
  for (const c of cols.rows) {
    if (!tables.has(c.table_name)) tables.set(c.table_name, []);
    tables.get(c.table_name)!.push(c);
    kinds.set(c.table_name, c.table_type);
  }

  const relationships = (table: string) => {
    const list = fks.rows.filter((f) => f.table_name === table);
    if (list.length === 0) return "[]";
    return `[\n${list
      .map(
        (f) => `          {
            foreignKeyName: "${f.constraint_name}"
            columns: [${f.columns.map((c) => `"${c}"`).join(", ")}]
            isOneToOne: ${f.one_to_one}
            referencedRelation: "${f.ref_table}"
            referencedColumns: [${f.ref_columns.map((c) => `"${c}"`).join(", ")}]
          },`,
      )
      .join("\n")}\n        ]`;
  };

  const tableBlocks: string[] = [];
  const viewBlocks: string[] = [];
  for (const [name, columns] of [...tables.entries()].sort()) {
    const isView = kinds.get(name) === "VIEW";
    const row = columns
      .map((c) => {
        const nullable = isView || c.is_nullable === "YES";
        return `          ${c.column_name}: ${tsType(c.udt_name)}${nullable ? " | null" : ""}`;
      })
      .join("\n");
    if (isView) {
      viewBlocks.push(`      ${name}: {
        Row: {
${row}
        }
        Relationships: []
      }`);
      continue;
    }
    const insert = columns
      .filter((c) => c.is_generated !== "ALWAYS")
      .map((c) => {
        const optional = c.is_nullable === "YES" || c.column_default !== null || c.is_identity === "YES";
        return `          ${c.column_name}${optional ? "?" : ""}: ${tsType(c.udt_name)}${
          c.is_nullable === "YES" ? " | null" : ""
        }`;
      })
      .join("\n");
    const update = columns
      .filter((c) => c.is_generated !== "ALWAYS")
      .map((c) => `          ${c.column_name}?: ${tsType(c.udt_name)}${c.is_nullable === "YES" ? " | null" : ""}`)
      .join("\n");
    tableBlocks.push(`      ${name}: {
        Row: {
${row}
        }
        Insert: {
${insert}
        }
        Update: {
${update}
        }
        Relationships: ${relationships(name)}
      }`);
  }

  const fnBlocks = fns.rows.map((f) => {
    const args =
      f.arg_types.length === 0
        ? "never"
        : `{ ${f.arg_types
            .map((t, i) => {
              const optional = i >= f.arg_types.length - f.defaults ? "?" : "";
              return `${f.arg_names?.[i] ?? `arg${i}`}${optional}: ${tsType(t)}`;
            })
            .join("; ")} }`;
    const ret = `${tsType(f.returns)}${f.returns_set ? "[]" : ""}`;
    return `      ${f.name}: { Args: ${args}; Returns: ${ret} }`;
  });

  const out = `// Generado por scripts/gen-db-types-local.ts. NO editar a mano.
// Con el proyecto de Supabase enlazado se reemplaza con \`npm run db:types\`.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "13"
  }
  public: {
    Tables: {
${tableBlocks.join("\n")}
    }
    Views: {
${viewBlocks.join("\n")}
    }
    Functions: {
${fnBlocks.join("\n")}
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database["public"]

export type Tables<T extends keyof (PublicSchema["Tables"] & PublicSchema["Views"])> =
  (PublicSchema["Tables"] & PublicSchema["Views"])[T] extends { Row: infer R } ? R : never

export type TablesInsert<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T] extends { Insert: infer I } ? I : never

export type TablesUpdate<T extends keyof PublicSchema["Tables"]> =
  PublicSchema["Tables"][T] extends { Update: infer U } ? U : never
`;

  const target = join(__dirname, "..", "src", "lib", "supabase", "database.types.ts");
  writeFileSync(target, out);
  console.log(`Tipos escritos en ${target} (${tables.size} tablas/vistas, ${fns.rows.length} funciones)`);
  await db.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
