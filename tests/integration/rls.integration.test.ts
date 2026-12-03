/**
 * Pruebas de RLS contra el proyecto REAL de Supabase (desarrollo).
 * Necesitan .env.local con URL + publishable key, y para las pruebas por rol
 * DEV_USERS_PASSWORD con los usuarios creados por `npm run setup:dev`.
 * Sin esas variables se omiten.
 *
 * Solo LEEN o intentan escrituras que deben fallar: no modifican datos.
 */
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/database.types";

config({ path: ".env.local", quiet: true });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const password = process.env.DEV_USERS_PASSWORD ?? "";
const configured = Boolean(url && key);

function client(): SupabaseClient<Database> {
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function signedIn(email: string) {
  const c = client();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`${email}: ${error.message}`);
  return c;
}

describe.skipIf(!configured)("RLS · visitante anónimo", () => {
  it("lee el catálogo activo", async () => {
    const { data, error } = await client().from("catalog_products").select("id, name").limit(5);
    expect(error).toBeNull();
    expect(data!.length).toBeGreaterThan(0);
  });

  it("no ve costos ni precios por volumen", async () => {
    const { data } = await client().from("price_tiers").select("*").limit(1);
    expect(data ?? []).toHaveLength(0);
  });

  it("no ve pedidos, clientes ni perfiles", async () => {
    for (const table of ["orders", "customers", "profiles", "audit_log"] as const) {
      const { data } = await client().from(table).select("*").limit(1);
      expect(data ?? [], table).toHaveLength(0);
    }
  });

  it("no puede crear pedidos directamente", async () => {
    const { error } = await client().rpc("create_order", { p_payload: {} });
    expect(error).not.toBeNull();
    const ins = await client()
      .from("orders")
      .insert({} as Database["public"]["Tables"]["orders"]["Insert"]);
    expect(ins.error).not.toBeNull();
  });

  it("no puede cambiar la configuración", async () => {
    const { data } = await client().from("store_settings").update({ business_name: "hackeado" }).eq("id", 1).select();
    expect(data ?? []).toHaveLength(0);
  });
});

describe.skipIf(!configured || !password)("RLS · por rol", () => {
  it("cliente: no ve pedidos de otros ni usuarios", async () => {
    const c = await signedIn("cliente@limen7.test");
    const { data: access } = await c.rpc("my_access");
    expect((access as { level: number }).level).toBe(10);
    const { data } = await c.from("user_roles").select("user_id, role_code");
    expect((data ?? []).every((r) => r.role_code === "customer")).toBe(true);
  });

  it("cajero: ve pedidos pero no puede cambiar precios", async () => {
    const c = await signedIn("cajero@limen7.test");
    const { error } = await c.from("orders").select("id").limit(1);
    expect(error).toBeNull();
    const { data: v } = await c.from("product_variants").select("id, retail_price").limit(1).single();
    const upd = await c
      .from("product_variants")
      .update({ retail_price: Number(v!.retail_price) + 1 })
      .eq("id", v!.id)
      .select();
    expect(upd.error !== null || (upd.data ?? []).length === 0).toBe(true);
  });

  it("admin: no puede otorgarse el rol de propietario", async () => {
    const c = await signedIn("admin@limen7.test");
    const { data: me } = await c.auth.getUser();
    const { error } = await c.from("user_roles").insert({ user_id: me.user!.id, role_code: "owner" });
    expect(error).not.toBeNull();
  });

  it("propietario: nivel 50 con todos los permisos", async () => {
    const c = await signedIn("propietario@limen7.test");
    const { data } = await c.rpc("my_access");
    const a = data as { level: number; permissions: string[] };
    expect(a.level).toBe(50);
    expect(a.permissions).toContain("gestionar_usuarios");
  });
});

describe.skipIf(configured)("RLS · Supabase real", () => {
  it.skip("omitido: falta .env.local con las llaves de Supabase", () => {});
});
