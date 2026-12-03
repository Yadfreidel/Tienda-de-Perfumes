/**
 * Ventas simultáneas contra el proyecto REAL de Supabase (solo desarrollo).
 *
 * ESCRIBE DATOS que no se pueden borrar (facturas, lotes): por eso solo corre con
 * L7_WRITE_TESTS=1, además de .env.local y DEV_USERS_PASSWORD (`npm run setup:dev`).
 * Nunca lo actives contra producción.
 *
 * Criterio de aceptación: dos ventas simultáneas nunca generan el mismo número
 * de factura ni dejan stock negativo.
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/supabase/database.types";

config({ path: ".env.local", quiet: true });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const password = process.env.DEV_USERS_PASSWORD ?? "";
const enabled = Boolean(url && key && password && process.env.L7_WRITE_TESTS === "1");

async function signedIn(email: string) {
  const c = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`${email}: ${error.message}`);
  return c;
}

describe.skipIf(!enabled)("Ventas simultáneas (escribe datos)", () => {
  it("10 ventas a la vez de un producto con 3 unidades: 3 pasan, números distintos, stock 0", async () => {
    const admin = await signedIn("admin@limen7.test");
    const cashier = await signedIn("cajero@limen7.test");

    // Producto de prueba con exactamente 3 unidades.
    const sku = `CONC-${Date.now()}`;
    const product = await admin
      .from("products")
      .insert({ slug: sku.toLowerCase(), name: `Prueba concurrencia ${sku}` })
      .select("id")
      .single();
    expect(product.error).toBeNull();
    const variant = await admin
      .from("product_variants")
      .insert({ product_id: product.data!.id, sku, kind: "bottle", size_ml: 100, retail_price: 1000 })
      .select("id")
      .single();
    expect(variant.error).toBeNull();
    const adj = await admin.rpc("adjust_stock", {
      p_variant: variant.data!.id,
      p_units: 3,
      p_reason: "hallazgo",
      p_note: "prueba de concurrencia",
    });
    expect(adj.error).toBeNull();

    // Caja abierta del cajero (si ya tenía una, se usa esa).
    await cashier.rpc("open_cash_session", { p_opening_amount: 0 });

    const sale = () =>
      cashier.rpc("create_invoice", {
        p_payload: {
          price_list: "retail",
          items: [{ variant_id: variant.data!.id, sale_unit: "unit", quantity: 1, discount: 0 }],
          payments: [{ method: "cash", amount: 1000 }],
        },
      });
    const results = await Promise.all(Array.from({ length: 10 }, sale));
    const ok = results.filter((r) => !r.error).map((r) => (r.data as { code: string }).code);
    const failed = results.filter((r) => r.error);

    expect(ok).toHaveLength(3);
    expect(new Set(ok).size).toBe(3);
    expect(failed.every((r) => r.error!.message === "insufficient_stock")).toBe(true);

    const left = await cashier.rpc("variant_available", { p_variant: variant.data!.id });
    expect(Number(left.data)).toBe(0);

    // Desactiva el producto de prueba para que no aparezca en la tienda.
    await admin.from("products").update({ active: false }).eq("id", product.data!.id);
  });
});
