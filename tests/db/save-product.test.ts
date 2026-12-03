import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, errorOf } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});

const product = (over: Record<string, unknown> = {}) => ({
  name: "Nuevo Ámbar",
  brand_id: null,
  category_id: null,
  gender: "unisex",
  concentration: "EDP",
  description: "Prueba",
  notes_top: ["Bergamota"],
  notes_heart: [],
  notes_base: ["Ámbar"],
  image_url: null,
  featured: false,
  active: true,
  variants: [
    { sku: "T-100", kind: "bottle", size_ml: 100, retail_price: 5000, compare_at_price: null, active: true },
    { sku: "T-D10", kind: "decant", size_ml: 10, retail_price: 700, compare_at_price: null, active: true },
  ],
  ...over,
});

describe("save_product", () => {
  it("el admin crea producto con frasco y decant enlazado", async () => {
    await as(db, "admin", async (tx) => {
      const r = await tx.query<{ id: string }>(`select public.save_product($1::jsonb) as id`, [
        JSON.stringify(product()),
      ]);
      const id = r.rows[0].id;
      const p = await tx.query<{ slug: string }>(`select slug from public.products where id = $1`, [id]);
      expect(p.rows[0].slug).toBe("nuevo-ambar");
      const v = await tx.query<{ sku: string; source: string | null; bottle: string }>(
        `select d.sku, d.source_variant_id as source, b.id as bottle
         from public.product_variants d, public.product_variants b
         where d.sku = 'T-D10' and b.sku = 'T-100'`,
      );
      expect(v.rows[0].source).toBe(v.rows[0].bottle);
    });
  });

  it("genera slug único si el nombre se repite", async () => {
    await as(db, "admin", async (tx) => {
      await tx.query(`select public.save_product($1::jsonb)`, [
        JSON.stringify(
          product({ name: "Noche de Plata", variants: [{ sku: "X1", kind: "bottle", size_ml: 50, retail_price: 1 }] }),
        ),
      ]);
      const r = await tx.query<{ n: number }>(
        `select count(*)::int as n from public.products where slug like 'noche-de-plata%'`,
      );
      expect(r.rows[0].n).toBe(2);
    });
  });

  it("si una presentación falla, no se guarda nada", async () => {
    const before = await db.query<{ n: number }>(`select count(*)::int as n from public.products`);
    const err = await as(db, "admin", (tx) =>
      errorOf(
        tx.query(`select public.save_product($1::jsonb)`, [
          JSON.stringify(
            product({
              name: "Fallido",
              variants: [
                { sku: "OK-1", kind: "bottle", size_ml: 100, retail_price: 1 },
                { sku: "L7-NDP-100", kind: "bottle", size_ml: 50, retail_price: 1 }, // SKU repetido
              ],
            }),
          ),
        ]),
      ),
    );
    expect(err).toMatch(/duplicate key/);
    const after = await db.query<{ n: number }>(`select count(*)::int as n from public.products`);
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it("un decant sin frasco se rechaza", async () => {
    const err = await as(db, "admin", (tx) =>
      errorOf(
        tx.query(`select public.save_product($1::jsonb)`, [
          JSON.stringify(product({ variants: [{ sku: "D-ONLY", kind: "decant", size_ml: 5, retail_price: 300 }] })),
        ]),
      ),
    );
    expect(err).toMatch(/necesitan un frasco/);
  });

  it("cajero y anónimo no pueden guardar productos", async () => {
    const cashier = await as(db, "cashier", (tx) =>
      errorOf(tx.query(`select public.save_product($1::jsonb)`, [JSON.stringify(product())])),
    );
    expect(cashier).toMatch(/row-level security/);
    const anon = await as(db, "anon", (tx) =>
      errorOf(tx.query(`select public.save_product($1::jsonb)`, [JSON.stringify(product())])),
    );
    expect(anon).toMatch(/permission denied/);
  });

  it("editar el precio sin 'editar_precios' falla aunque pueda gestionar productos", async () => {
    const id = await db.query<{ id: string; vid: string }>(
      `select p.id, v.id as vid from public.products p join public.product_variants v on v.product_id = p.id where v.sku = 'L7-CR-100'`,
    );
    await db.query(
      `delete from public.role_permissions where role_code = 'admin' and permission_code = 'editar_precios'`,
    );
    try {
      const err = await as(db, "admin", (tx) =>
        errorOf(
          tx.query(`select public.save_product($1::jsonb)`, [
            JSON.stringify(
              product({
                id: id.rows[0].id,
                name: "Cedro Real",
                variants: [{ id: id.rows[0].vid, sku: "L7-CR-100", kind: "bottle", size_ml: 100, retail_price: 1 }],
              }),
            ),
          ]),
        ),
      );
      expect(err).toMatch(/editar_precios/);
    } finally {
      await db.query(`insert into public.role_permissions values ('admin', 'editar_precios')`);
    }
  });
});
