import { randomUUID } from "node:crypto";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, become, createTestDb, errorOf, TEST_USERS } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});

const bottle = (sku: string, units: number, size = 100) => ({
  sku,
  kind: "bottle",
  size_ml: size,
  retail_price: 3500,
  initial_units: units,
  initial_unit_cost: 1250,
});
const product = (variants: object[], active = true) => ({
  name: "Perfume inventario inicial",
  gender: "unisex",
  active,
  variants,
});

async function save(tx: Transaction, input: object, request = randomUUID()) {
  const result = await tx.query<{ id: string }>("select public.save_product_with_inventory($1::jsonb, $2) as id", [
    JSON.stringify(input),
    request,
  ]);
  return result.rows[0].id;
}

async function publicUnits(tx: Transaction, id: string) {
  const { rows } = await tx.query<{ variants: { sku: string; available_units: number }[] }>(
    "select variants from public.catalog_products where id = $1",
    [id],
  );
  return Object.fromEntries((rows[0]?.variants ?? []).map((variant) => [variant.sku, variant.available_units]));
}

describe("inventario inicial del producto", () => {
  it("alimenta Existencias y el catálogo por tamaño y registra un solo lote por frasco al reintentar", async () => {
    await as(db, "postgres", async (tx) => {
      const data = product([
        bottle("QA-I100", 10),
        bottle("QA-I50", 2, 50),
        { sku: "QA-D10", kind: "decant", size_ml: 10, retail_price: 450 },
      ]);
      await become(tx, "admin");
      const request = randomUUID();
      const id = await save(tx, data, request);
      expect(await save(tx, data, request)).toBe(id);
      const levels = await tx.query<{ size: number; units: number }>(
        "select size_ml::int as size, full_units::int as units from public.inventory_levels where product_id = $1 order by size_ml",
        [id],
      );
      expect(levels.rows).toEqual([
        { size: 50, units: 2 },
        { size: 100, units: 10 },
      ]);
      await become(tx, "anon");
      expect(await publicUnits(tx, id)).toEqual({ "QA-I100": 10, "QA-I50": 2, "QA-D10": 100 });
      await become(tx, "postgres");
      const { rows } = await tx.query<{ units: number; cost: number; kind: string }>(
        `select (l.initial_ml / l.size_ml)::int as units, l.unit_cost::int as cost, m.kind
         from public.stock_lots l join public.stock_movements m on m.lot_id = l.id
         join public.product_variants v on v.id = l.variant_id where v.product_id = $1 order by units`,
        [id],
      );
      expect(rows).toEqual([
        { units: 2, cost: 1250, kind: "adjustment" },
        { units: 10, cost: 1250, kind: "adjustment" },
      ]);
      const { rows: variants } = await tx.query<{ id: string }>(
        "select id from public.product_variants where sku = 'QA-I100'",
      );
      const variantId = variants[0].id;
      for (const [sold, left] of [
        [7, 3],
        [2, 1],
        [1, 0],
      ]) {
        await tx.query("select private.consume_stock($1, $2, 'sale', 'test', null)", [variantId, sold]);
        await become(tx, "anon");
        expect((await publicUnits(tx, id))["QA-I100"]).toBe(left);
        await become(tx, "postgres");
      }
      await become(tx, "admin");
      await tx.query("select public.adjust_stock($1, 4, 'hallazgo')", [variantId]);
      expect((await publicUnits(tx, id))["QA-I100"]).toBe(4);
      expect(await errorOf(save(tx, { ...data, name: "Otro producto" }, request))).toMatch(/product_request_changed/);
    });
  });

  it("conserva el guardado oculto, acepta cero y editar el precio no cambia las existencias", async () => {
    await as(db, "admin", async (tx) => {
      const id = await save(tx, product([bottle("QA-HIDDEN", 4), bottle("QA-ZERO", 0, 50)], false));
      expect(await publicUnits(tx, id)).toEqual({});
      const { rows } = await tx.query<{ id: string }>("select id from public.product_variants where sku = 'QA-HIDDEN'");
      const variant = { id: rows[0].id, sku: "QA-HIDDEN", kind: "bottle", size_ml: 100, retail_price: 4000 };
      const edited = { ...product([variant], false), id };
      await save(tx, edited);
      const levels = await tx.query<{ full_units: string; lot_count: number }>(
        "select full_units::text, lot_count::int from public.inventory_levels where product_id = $1 order by size_ml",
        [id],
      );
      expect(levels.rows).toEqual([
        { full_units: "0", lot_count: 0 },
        { full_units: "4", lot_count: 1 },
      ]);
    });
  });

  it("permite alta sin stock a quien solo gestiona productos y exige permiso al añadir stock", async () => {
    await as(db, "postgres", async (tx) => {
      await tx.query(
        "insert into public.user_permissions (user_id, permission_code) values ($1, 'gestionar_productos')",
        [TEST_USERS.cashier],
      );
      await become(tx, "cashier");
      expect(await save(tx, product([bottle("QA-ONLY-PRODUCT", 0)]))).toBeTruthy();
      expect(await errorOf(save(tx, product([bottle("QA-FORBIDDEN-STOCK", 1)])))).toMatch(/initial_stock_permission/);
    });
  });

  it("revierte lote, movimiento y catálogo si falla la segunda entrada", async () => {
    await as(db, "admin", async (tx) => {
      const input = JSON.stringify(
        product([bottle("QA-ROLLBACK-1", 10), bottle("QA-ROLLBACK-2", 100_000_000, 20_000)]),
      );
      await tx.exec(`do $$
        begin
          perform public.save_product_with_inventory('${input}'::jsonb, gen_random_uuid());
          raise exception 'Se esperaba un desbordamiento del volumen del lote';
        exception when numeric_value_out_of_range then null;
        end $$;`);
      const { rows } = await tx.query("select id from public.products where name = 'Perfume inventario inicial'");
      expect(rows).toEqual([]);
    });
  });
});
