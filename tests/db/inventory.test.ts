/**
 * Inventario por lotes: costo real, PEPS, decants, ajustes, permisos.
 * Cada prueba corre en una transacción que se revierte.
 */
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, errorOf, TEST_USERS } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});

type Alloc = { lot_id: string; quantity_ml: string; unit_cost: string; cost: string };

/** Producto de prueba con frasco de 100 ml y decant de 10 ml. */
async function testProduct(tx: Transaction) {
  const p = await tx.query<{ id: string }>(
    `insert into public.products (slug, name) values ('prueba-peps', 'Prueba PEPS') returning id`,
  );
  const bottle = await tx.query<{ id: string }>(
    `insert into public.product_variants (product_id, sku, kind, size_ml, retail_price)
     values ($1, 'T-PEPS-100', 'bottle', 100, 1800) returning id`,
    [p.rows[0].id],
  );
  const decant = await tx.query<{ id: string }>(
    `insert into public.product_variants (product_id, sku, kind, size_ml, retail_price, source_variant_id)
     values ($1, 'T-PEPS-D10', 'decant', 10, 400, $2) returning id`,
    [p.rows[0].id, bottle.rows[0].id],
  );
  return { productId: p.rows[0].id, bottle: bottle.rows[0].id, decant: decant.rows[0].id };
}

/** Lote A: 10 a RD$ 1,000 (más viejo). Lote B: 10 a RD$ 1,200. */
async function lotsAB(tx: Transaction, variant: string) {
  await tx.query(
    `select private.add_lot($1, 10, 1000, 'purchase', 'purchase', p_received_at => '2026-01-01'::timestamptz)`,
    [variant],
  );
  await tx.query(
    `select private.add_lot($1, 10, 1200, 'purchase', 'purchase', p_received_at => '2026-02-01'::timestamptz)`,
    [variant],
  );
}

const consume = (tx: Transaction, variant: string, qty: number) =>
  tx.query<Alloc>(`select * from private.consume_stock($1, $2, 'sale', 'test', null)`, [variant, qty]);

const available = async (tx: Transaction, variant: string) =>
  Number((await tx.query<{ n: string }>(`select public.variant_available($1) as n`, [variant])).rows[0].n);

describe("PEPS (ejemplo del documento, sección 6)", () => {
  it("vender 10 a RD$ 1,800: PEPS gana RD$ 8,000 y el promedio ponderado RD$ 7,000", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await testProduct(tx);
      await lotsAB(tx, bottle);
      const { rows } = await consume(tx, bottle, 10);
      expect(rows).toHaveLength(1);
      const cost = rows.reduce((s, r) => s + Number(r.cost), 0);
      expect(10 * 1800 - cost).toBe(8000);

      const w = await tx.query<{ c: string }>(`select private.weighted_cost($1) as c`, [bottle]);
      expect(Number(w.rows[0].c)).toBe(1100);
      expect(10 * 1800 - 10 * Number(w.rows[0].c)).toBe(7000);
    });
  });

  it("una venta que cruza dos lotes guarda dos consumos con su costo", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await testProduct(tx);
      await lotsAB(tx, bottle);
      const { rows } = await consume(tx, bottle, 15);
      expect(rows.map((r) => [Number(r.quantity_ml), Number(r.unit_cost)])).toEqual([
        [1000, 1000],
        [500, 1200],
      ]);
      expect(rows.reduce((s, r) => s + Number(r.cost), 0)).toBe(16000);
      expect(await available(tx, bottle)).toBe(5);
    });
  });

  it("sin stock suficiente falla y no descuenta nada", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await testProduct(tx);
      await lotsAB(tx, bottle);
      await tx.query("savepoint s");
      expect(await errorOf(consume(tx, bottle, 21))).toBe("insufficient_stock");
      await tx.query("rollback to savepoint s");
      expect(await available(tx, bottle)).toBe(20);
      const m = await tx.query<{ n: number }>(
        `select count(*)::int as n from public.stock_movements where variant_id = $1 and kind = 'sale'`,
        [bottle],
      );
      expect(m.rows[0].n).toBe(0);
    });
  });
});

describe("Decants", () => {
  it("un decant de 10 ml descuenta 10 ml del frasco madre al costo proporcional", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle, decant } = await testProduct(tx);
      await lotsAB(tx, bottle);
      const { rows } = await consume(tx, decant, 1);
      expect(rows).toHaveLength(1);
      expect(Number(rows[0].quantity_ml)).toBe(10);
      expect(Number(rows[0].cost)).toBe(100); // 10 ml de un frasco de RD$ 1,000
      // 19 frascos completos + uno abierto con 90 ml.
      expect(await available(tx, bottle)).toBe(19);
      expect(await available(tx, decant)).toBe(199);
    });
  });

  it("el siguiente decant sale del frasco ya abierto, no de otro lote", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle, decant } = await testProduct(tx);
      await lotsAB(tx, bottle);
      await consume(tx, decant, 1);
      const second = await consume(tx, decant, 9);
      expect(second.rows).toHaveLength(1);
      expect(await available(tx, bottle)).toBe(19); // el abierto quedó vacío
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [TEST_USERS.admin]);
      const lv = await tx.query<{ open_ml: string; full_units: string }>(
        `select open_ml, full_units from public.inventory_levels where variant_id = $1`,
        [bottle],
      );
      expect(Number(lv.rows[0].open_ml)).toBe(0);
      expect(Number(lv.rows[0].full_units)).toBe(19);
    });
  });

  it("un frasco completo no se toma de un frasco abierto", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle, decant } = await testProduct(tx);
      await tx.query(`select private.add_lot($1, 1, 1000, 'purchase', 'purchase')`, [bottle]);
      await consume(tx, decant, 1); // queda 90 ml
      expect(await available(tx, bottle)).toBe(0);
      expect(await errorOf(consume(tx, bottle, 1))).toBe("insufficient_stock");
    });
  });
});

describe("Recibir compra (costo real)", () => {
  async function draftPurchase(tx: Transaction, variant: string) {
    const s = await tx.query<{ id: string }>(
      `insert into public.suppliers (name) values ('Suplidor prueba') returning id`,
    );
    const po = await tx.query<{ id: string }>(
      `insert into public.purchase_orders (supplier_id, currency_code, exchange_rate) values ($1, 'USD', 60) returning id`,
      [s.rows[0].id],
    );
    const other = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-CR-100'`);
    await tx.query(
      `insert into public.purchase_items (purchase_order_id, variant_id, quantity, supplier_unit_cost) values
       ($1, $2, 10, 20), ($1, $3, 10, 10)`,
      [po.rows[0].id, variant, other.rows[0].id],
    );
    await tx.query(
      `insert into public.purchase_costs (purchase_order_id, kind, amount, currency_code) values
       ($1, 'flete', 100, 'USD'), ($1, 'aduana', 4000, 'DOP')`,
      [po.rows[0].id],
    );
    return po.rows[0].id;
  }

  it("reparte los gastos del contenedor entre todas las unidades y convierte la moneda", async () => {
    await as(db, "admin", async (tx) => {
      const v = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-FA-100'`);
      const po = await draftPurchase(tx, v.rows[0].id);
      const r = await tx.query<{ r: { lots: number; units: number } }>(
        `select public.receive_purchase_order($1) as r`,
        [po],
      );
      expect(r.rows[0].r.lots).toBe(2);
      // gastos = 100 USD × 60 + 4,000 = 10,000 / 20 unidades = 500 por unidad
      const costs = await tx.query<{ sku: string; unit_cost: string }>(
        `select sku, unit_cost from public.lot_costs where purchase_order_id = $1 order by sku`,
        [po],
      );
      expect(costs.rows.map((c) => [c.sku, Number(c.unit_cost)])).toEqual([
        ["L7-CR-100", 1100],
        ["L7-FA-100", 1700],
      ]);
    });
  });

  it("una compra recibida no se recibe dos veces ni se edita", async () => {
    await as(db, "admin", async (tx) => {
      const v = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-FA-100'`);
      const po = await draftPurchase(tx, v.rows[0].id);
      await tx.query(`select public.receive_purchase_order($1)`, [po]);
      await tx.query("savepoint s");
      expect(await errorOf(tx.query(`select public.receive_purchase_order($1)`, [po]))).toMatch(/ya fue recibida/);
      await tx.query("rollback to savepoint s");
      expect(
        await errorOf(tx.query(`update public.purchase_orders set exchange_rate = 1 where id = $1`, [po])),
      ).toMatch(/ya está cerrada/);
      await tx.query("rollback to savepoint s");
      const items = await tx.query(
        `update public.purchase_items set quantity = 99 where purchase_order_id = $1 returning id`,
        [po],
      );
      expect(items.rows).toHaveLength(0); // RLS: solo borradores
    });
  });

  it("no se puede marcar como recibida sin pasar por la función", async () => {
    await as(db, "admin", async (tx) => {
      const v = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-FA-100'`);
      const po = await draftPurchase(tx, v.rows[0].id);
      expect(
        await errorOf(tx.query(`update public.purchase_orders set status = 'received' where id = $1`, [po])),
      ).not.toBeNull();
    });
  });

  it("un decant no puede entrar como línea de compra", async () => {
    await as(db, "admin", async (tx) => {
      const s = await tx.query<{ id: string }>(`insert into public.suppliers (name) values ('S2') returning id`);
      const po = await tx.query<{ id: string }>(
        `insert into public.purchase_orders (supplier_id) values ($1) returning id`,
        [s.rows[0].id],
      );
      const d = await tx.query<{ id: string }>(`select id from public.product_variants where kind = 'decant' limit 1`);
      expect(
        await errorOf(
          tx.query(
            `insert into public.purchase_items (purchase_order_id, variant_id, quantity, supplier_unit_cost) values ($1, $2, 1, 1)`,
            [po.rows[0].id, d.rows[0].id],
          ),
        ),
      ).toMatch(/Solo los frascos/);
    });
  });
});

describe("Ajustes y conteo", () => {
  it("una merma descuenta stock, exige motivo y queda en auditoría", async () => {
    await as(db, "admin", async (tx) => {
      const v = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-FA-100'`);
      const id = v.rows[0].id;
      await tx.query("savepoint s");
      expect(await errorOf(tx.query(`select public.adjust_stock($1, -1, null)`, [id]))).toMatch(/motivo/);
      await tx.query("rollback to savepoint s");
      expect(await errorOf(tx.query(`select public.adjust_stock($1, -1, 'otro', '')`, [id]))).toMatch(/nota/);
      await tx.query("rollback to savepoint s");

      await tx.query(`select public.adjust_stock($1, -2, 'rotura', 'Se cayeron')`, [id]);
      expect(await available(tx, id)).toBe(8);
      const audit = await tx.query<{ actor_id: string }>(
        `select actor_id from public.audit_log where table_name = 'stock_movements' order by id desc limit 1`,
      );
      expect(audit.rows[0].actor_id).toBe(TEST_USERS.admin);
    });
  });

  it("una entrada por ajuste crea un lote al último costo conocido", async () => {
    await as(db, "admin", async (tx) => {
      const v = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-FA-100'`);
      await tx.query(`select public.adjust_stock($1, 1, 'hallazgo', 'Apareció en bodega')`, [v.rows[0].id]);
      expect(await available(tx, v.rows[0].id)).toBe(11);
    });
  });

  it("el conteo físico deja el stock en lo contado", async () => {
    await as(db, "admin", async (tx) => {
      const v = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-FA-100'`);
      const r = await tx.query<{ d: string }>(`select public.set_stock_count($1, 750, 'Conteo mensual') as d`, [
        v.rows[0].id,
      ]);
      expect(Number(r.rows[0].d)).toBe(-250);
      const lv = await tx.query<{ full_units: string; open_ml: string }>(
        `select full_units, open_ml from public.inventory_levels where variant_id = $1`,
        [v.rows[0].id],
      );
      expect(Number(lv.rows[0].full_units)).toBe(7);
      expect(Number(lv.rows[0].open_ml)).toBe(50);
    });
  });

  it("los movimientos no se editan ni se borran", async () => {
    await as(db, "service", async (tx) => {
      await tx.query("savepoint s");
      expect(await errorOf(tx.query(`update public.stock_movements set quantity_ml = 1`))).toMatch(/no se modifican/);
      await tx.query("rollback to savepoint s");
      expect(await errorOf(tx.query(`delete from public.stock_movements`))).toMatch(/no se modifican/);
    });
  });
});

describe("Permisos de inventario (RLS)", () => {
  it("el cajero ve existencias pero NO costos", async () => {
    await as(db, "cashier", async (tx) => {
      const lv = await tx.query(`select sku, full_units from public.inventory_levels`);
      expect(lv.rows.length).toBeGreaterThan(0);
      await tx.query("savepoint s");
      expect(await errorOf(tx.query(`select unit_cost from public.stock_lots limit 1`))).toMatch(/permission denied/);
      await tx.query("rollback to savepoint s");
      expect((await tx.query(`select * from public.lot_costs`)).rows).toHaveLength(0);
      expect((await tx.query(`select * from public.variant_costs`)).rows).toHaveLength(0);
      expect((await tx.query(`select * from public.purchase_orders`)).rows).toHaveLength(0);
      expect((await tx.query(`select * from public.suppliers`)).rows).toHaveLength(0);
    });
  });

  it("el cajero no puede ajustar ni recibir compras", async () => {
    await as(db, "cashier", async (tx) => {
      const v = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-FA-100'`);
      await tx.query("savepoint s");
      expect(await errorOf(tx.query(`select public.adjust_stock($1, -1, 'merma')`, [v.rows[0].id]))).toMatch(
        /Permiso denegado/,
      );
      await tx.query("rollback to savepoint s");
      expect(await errorOf(tx.query(`select private.consume_stock($1, 1, 'sale')`, [v.rows[0].id]))).toMatch(
        /permission denied/,
      );
    });
  });

  it("clientes y visitantes no ven lotes, movimientos ni costos", async () => {
    for (const role of ["anon", "customer", "wholesale"] as const) {
      await as(db, role, async (tx) => {
        for (const q of [
          `select id from public.stock_lots`,
          `select id from public.stock_movements`,
          `select * from public.lot_costs`,
          `select * from public.inventory_levels`,
        ]) {
          await tx.query("savepoint s");
          const rows = await tx.query(q).then(
            (r) => r.rows,
            () => [],
          );
          await tx.query("rollback to savepoint s");
          expect(rows, `${role}: ${q}`).toHaveLength(0);
        }
      });
    }
  });

  it("el administrador ve costos, valor del inventario y promedio ponderado", async () => {
    await as(db, "admin", async (tx) => {
      const r = await tx.query<{ weighted_unit_cost: string; last_unit_cost: string; stock_value_cost: string }>(
        `select weighted_unit_cost, last_unit_cost, stock_value_cost from public.variant_costs where sku = 'L7-OI-100'`,
      );
      expect(Number(r.rows[0].last_unit_cost)).toBeGreaterThan(Number(r.rows[0].weighted_unit_cost));
      expect(Number(r.rows[0].stock_value_cost)).toBeGreaterThan(0);
      const h = await tx.query<{ change_pct: string | null }>(
        `select change_pct from public.lot_costs where sku = 'L7-OI-100' order by received_at`,
      );
      expect(h.rows[0].change_pct).toBeNull();
      expect(Number(h.rows[1].change_pct)).toBeGreaterThan(0);
    });
  });
});

describe("Stock en la tienda", () => {
  it("el catálogo marca agotado lo que no tiene stock y no expone cantidades", async () => {
    await as(db, "anon", async (tx) => {
      const r = await tx.query<{ in_stock: boolean; variants: { in_stock: boolean }[] }>(
        `select in_stock, variants from public.catalog_products where slug = 'cedro-real'`,
      );
      expect(r.rows[0].in_stock).toBe(false);
      expect(r.rows[0].variants[0].in_stock).toBe(false);
      expect(Object.keys(r.rows[0].variants[0])).not.toContain("available");
    });
  });

  it("un pedido web no puede pedir más de lo que hay", async () => {
    await as(db, "service", async (tx) => {
      const v = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-CR-100'`);
      const payload = {
        customer: { name: "Ana", phone: "8095551234" },
        delivery: { method: "pickup" },
        items: [{ variant_id: v.rows[0].id, quantity: 1 }],
      };
      expect(await errorOf(tx.query(`select public.create_order($1::jsonb)`, [JSON.stringify(payload)]))).toBe(
        "out_of_stock",
      );
    });
  });

  it("lista de espera: se anota por el servidor, sin duplicados; el público no puede escribir directo", async () => {
    await as(db, "service", async (tx) => {
      const v = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-CR-100'`);
      const p = JSON.stringify({ variant_id: v.rows[0].id, name: "Ana", phone: "809-555-1234" });
      await tx.query(`select public.join_waitlist($1::jsonb)`, [p]);
      await tx.query(`select public.join_waitlist($1::jsonb)`, [p]);
      const n = await tx.query<{ n: number }>(`select count(*)::int as n from public.waitlist`);
      expect(n.rows[0].n).toBe(1);
    });
    await as(db, "anon", async (tx) => {
      await tx.query("savepoint s");
      expect(await errorOf(tx.query(`select public.join_waitlist('{}'::jsonb)`))).toMatch(/permission denied/);
      await tx.query("rollback to savepoint s");
      expect(
        await errorOf(
          tx.query(`insert into public.waitlist (variant_id, name, phone) values (gen_random_uuid(), 'x', '1')`),
        ),
      ).toMatch(/permission denied/);
    });
  });
});

describe("Importación", () => {
  const rows = [
    {
      row: 2,
      sku: "IMP-001",
      name: "Importado Uno",
      brand: "Marca Nueva",
      category: "Árabes",
      gender: "hombre",
      size_ml: 100,
      quantity: 5,
      unit_cost: 1500,
      supplier: "Suplidor Importado",
      purchased_at: "2026-01-10",
      retail_price: 3500,
      wholesale_price: 2900,
    },
    { row: 3, sku: "IMP-001", quantity: 3, unit_cost: 1600, purchased_at: "2026-03-10" },
    { row: 4, sku: "L7-FA-100", quantity: 2, unit_cost: 2900, retail_price: 1 },
  ];
  const run = (tx: Transaction) =>
    tx.query<{ r: { job_id: string; lots: number; products_created: number; existing_skus: string[] } }>(
      `select public.import_inventory($1::jsonb) as r`,
      [JSON.stringify({ file_name: "prueba.csv", rows })],
    );

  it("crea productos, marcas y lotes de apertura; no cambia precios existentes", async () => {
    await as(db, "admin", async (tx) => {
      const { r } = (await run(tx)).rows[0];
      expect(r.lots).toBe(3);
      expect(r.products_created).toBe(1);
      expect(r.existing_skus).toEqual(["L7-FA-100"]);
      const v = await tx.query<{ id: string; retail_price: string }>(
        `select id, retail_price from public.product_variants where sku in ('IMP-001', 'L7-FA-100') order by sku`,
      );
      expect(await available(tx, v.rows[0].id)).toBe(8);
      expect(Number(v.rows[1].retail_price)).toBe(5900);
      const cat = await tx.query<{ slug: string }>(`select slug from public.categories where lower(name) = 'árabes'`);
      expect(cat.rows[0].slug).toBe("arabes"); // usa la categoría existente
      const tiers = await tx.query(`select 1 from public.price_tiers where variant_id = $1`, [v.rows[0].id]);
      expect(tiers.rows).toHaveLength(1);
    });
  });

  it("deshacer saca el stock y desactiva lo creado", async () => {
    await as(db, "admin", async (tx) => {
      const { r } = (await run(tx)).rows[0];
      await tx.query(`select public.revert_import($1)`, [r.job_id]);
      const v = await tx.query<{ id: string; active: boolean }>(
        `select id, active from public.product_variants where sku = 'IMP-001'`,
      );
      expect(v.rows[0].active).toBe(false);
      expect(await available(tx, v.rows[0].id)).toBe(0);
      const fa = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-FA-100'`);
      expect(await available(tx, fa.rows[0].id)).toBe(10);
    });
  });

  it("no se puede deshacer si un lote importado ya se vendió", async () => {
    await as(db, "admin", async (tx) => {
      const { r } = (await run(tx)).rows[0];
      await tx.query(`set local role postgres`);
      const v = await tx.query<{ id: string }>(`select id from public.product_variants where sku = 'IMP-001'`);
      await consume(tx, v.rows[0].id, 6);
      await tx.query(`set local role authenticated`);
      expect(await errorOf(tx.query(`select public.revert_import($1)`, [r.job_id]))).toMatch(/ya tuvieron ventas/);
    });
  });

  it("una fila inválida no importa nada", async () => {
    await as(db, "admin", async (tx) => {
      await tx.query("savepoint s");
      const bad = [...rows, { row: 9, sku: "IMP-002", name: "Sin precio", size_ml: 50, quantity: 1, unit_cost: 1 }];
      expect(
        await errorOf(
          tx.query(`select public.import_inventory($1::jsonb)`, [JSON.stringify({ file_name: "x", rows: bad })]),
        ),
      ).toMatch(/Fila 9: falta el precio/);
      await tx.query("rollback to savepoint s");
      const n = await tx.query(`select 1 from public.product_variants where sku = 'IMP-001'`);
      expect(n.rows).toHaveLength(0);
    });
  });

  it("el cajero no puede importar", async () => {
    await as(db, "cashier", async (tx) => {
      expect(await errorOf(run(tx))).toMatch(/Permiso denegado/);
    });
  });
});
