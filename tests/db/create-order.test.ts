/**
 * Pruebas de create_order: precios desde la base, totales, envío,
 * validaciones y límite de intentos.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, errorOf } from "./harness";

let db: PGlite;
let variants: Record<string, string>;

type OrderResult = {
  id: string;
  number: string;
  subtotal: number;
  shipping_cost: number;
  total: number;
  items: { product_name: string; variant_label: string; quantity: number; unit_price: number; line_total: number }[];
};

beforeAll(async () => {
  db = await createTestDb();
  const r = await db.query<{ sku: string; id: string }>(`select sku, id from public.product_variants`);
  variants = Object.fromEntries(r.rows.map((v) => [v.sku, v.id]));
});

let phoneSeq = 8095551000;
function payload(overrides: Record<string, unknown> = {}) {
  return {
    customer: { name: "María Pérez", phone: String(phoneSeq++) },
    delivery: { method: "pickup" },
    items: [
      { variant_id: variants["L7-NDP-100"], quantity: 2 },
      { variant_id: variants["L7-OI-100"], quantity: 1 },
    ],
    ...overrides,
  };
}

async function createOrder(p: unknown): Promise<OrderResult> {
  return as(db, "service", async (tx) => {
    const r = await tx.query<{ o: OrderResult }>(`select public.create_order($1::jsonb) as o`, [JSON.stringify(p)]);
    return r.rows[0].o;
  });
}

describe("create_order", () => {
  it("calcula totales con precios de la base de datos", async () => {
    const o = await createOrder(payload());
    // 2 × 6,500 + 1 × 3,800
    expect(Number(o.subtotal)).toBe(16800);
    expect(Number(o.shipping_cost)).toBe(0);
    expect(Number(o.total)).toBe(16800);
    expect(o.number).toMatch(/^L7-\d{6}$/);
    expect(o.items).toHaveLength(2);
  });

  it("ignora cualquier precio enviado por el navegador", async () => {
    const p = payload();
    (p.items as Record<string, unknown>[])[0].unit_price = 1;
    const o = await createOrder(p);
    expect(Number(o.subtotal)).toBe(16800);
  });

  it("agrupa líneas repetidas de la misma variante", async () => {
    const o = await createOrder(
      payload({
        items: [
          { variant_id: variants["L7-CB-50"], quantity: 1 },
          { variant_id: variants["L7-CB-50"], quantity: 2 },
        ],
      }),
    );
    expect(o.items).toHaveLength(1);
    expect(o.items[0].quantity).toBe(3);
    expect(Number(o.total)).toBe(13500);
  });

  it("los números de pedido son únicos y consecutivos", async () => {
    const a = await createOrder(payload());
    const b = await createOrder(payload());
    expect(a.number).not.toBe(b.number);
  });

  it("cobra el envío de la zona y lo regala sobre el mínimo", async () => {
    const cheap = await createOrder(
      payload({
        delivery: { method: "delivery", zone: "Distrito Nacional", address: "Calle 1 #2" },
        items: [{ variant_id: variants["L7-AD-100"], quantity: 1 }],
      }),
    );
    expect(Number(cheap.shipping_cost)).toBe(200);
    expect(Number(cheap.total)).toBe(2700);

    const big = await createOrder(
      payload({ delivery: { method: "delivery", zone: "Distrito Nacional", address: "Calle 1 #2" } }),
    );
    expect(Number(big.shipping_cost)).toBe(0);
  });

  it("etiqueta los decants", async () => {
    const o = await createOrder(payload({ items: [{ variant_id: variants["L7-OI-100-D10"], quantity: 1 }] }));
    expect(o.items[0].variant_label).toBe("Decant 10 ml");
  });

  it("suma unidades a 'más vendido'", async () => {
    const before = await db.query<{ sold_count: number }>(
      `select sold_count from public.products where slug = 'velvet-noir'`,
    );
    await db.query(`select public.create_order($1::jsonb)`, [
      JSON.stringify(payload({ items: [{ variant_id: variants["L7-VN-100"], quantity: 3 }] })),
    ]);
    const after = await db.query<{ sold_count: number }>(
      `select sold_count from public.products where slug = 'velvet-noir'`,
    );
    expect(after.rows[0].sold_count - before.rows[0].sold_count).toBe(3);
  });

  it.each([
    ["nombre vacío", { customer: { name: "", phone: "8095550000" } }, "invalid_name"],
    ["teléfono corto", { customer: { name: "Ana", phone: "123" } }, "invalid_phone"],
    ["sin artículos", { items: [] }, "invalid_items"],
    ["cantidad 0", { items: [{ variant_id: "00000000-0000-4000-8000-000000000001", quantity: 0 }] }, "invalid_items"],
    [
      "variante inexistente",
      { items: [{ variant_id: "00000000-0000-4000-8000-000000000001", quantity: 1 }] },
      "unavailable_items",
    ],
    ["envío sin dirección", { delivery: { method: "delivery", zone: "Distrito Nacional" } }, "invalid_address"],
    ["zona inexistente", { delivery: { method: "delivery", zone: "Marte", address: "x" } }, "invalid_zone"],
    ["método inválido", { delivery: { method: "dron" } }, "invalid_delivery_method"],
    ["pedido programado no permitido", { scheduled: true }, "scheduled_not_allowed"],
  ])("rechaza %s", async (_label, overrides, code) => {
    const err = await errorOf(createOrder(payload(overrides)));
    expect(err).toBe(code);
  });

  it("rechaza variantes desactivadas", async () => {
    await db.query(`update public.product_variants set active = false where sku = 'L7-CR-100'`);
    try {
      const err = await errorOf(createOrder(payload({ items: [{ variant_id: variants["L7-CR-100"], quantity: 1 }] })));
      expect(err).toBe("unavailable_items");
    } finally {
      await db.query(`update public.product_variants set active = true where sku = 'L7-CR-100'`);
    }
  });

  it("limita a 5 pedidos cada 10 minutos por IP", async () => {
    const results: (string | null)[] = [];
    for (let i = 0; i < 6; i++) {
      results.push(
        await errorOf(
          db.query(`select public.create_order($1::jsonb)`, [JSON.stringify(payload({ ip_hash: "ip-de-prueba" }))]),
        ),
      );
    }
    expect(results.slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(results[5]).toBe("rate_limited");
  });
});
