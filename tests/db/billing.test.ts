/**
 * Facturación: PEPS en la factura, numeración sin saltos, pagos, crédito,
 * descuentos, decants, anulaciones, devoluciones, caja y permisos.
 * Cada prueba corre en una transacción que se revierte.
 */
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, errorOf, TEST_USERS, type Role } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});

/** Cambia de usuario dentro de la transacción (o vuelve a dueño con "postgres"). */
async function become(tx: Transaction, role: Exclude<Role, "anon"> | "postgres") {
  await tx.exec(`reset role`);
  if (role === "postgres") {
    await tx.query(`select set_config('request.jwt.claim.sub', '', true)`);
    return;
  }
  await tx.exec(`set local role authenticated`);
  await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [TEST_USERS[role]]);
}

/** Frasco de 100 ml (RD$ 1,800), decant de 10 ml (RD$ 400) y lotes A (10 @ 1,000) y B (10 @ 1,200). */
async function setup(tx: Transaction, opts: { tax?: number } = {}) {
  await become(tx, "postgres");
  if (opts.tax !== undefined) await tx.query(`update public.store_settings set tax_rate = $1`, [opts.tax]);
  const p = await tx.query<{ id: string }>(
    `insert into public.products (slug, name) values ('prueba-pos', 'Prueba POS') returning id`,
  );
  const bottle = (
    await tx.query<{ id: string }>(
      `insert into public.product_variants (product_id, sku, barcode, kind, size_ml, retail_price)
       values ($1, 'T-POS-100', '7460000000001', 'bottle', 100, 1800) returning id`,
      [p.rows[0].id],
    )
  ).rows[0].id;
  const decant = (
    await tx.query<{ id: string }>(
      `insert into public.product_variants (product_id, sku, kind, size_ml, retail_price, source_variant_id)
       values ($1, 'T-POS-D10', 'decant', 10, 400, $2) returning id`,
      [p.rows[0].id, bottle],
    )
  ).rows[0].id;
  await tx.query(`insert into public.price_tiers (variant_id, min_qty, unit_price) values ($1, 6, 1500)`, [bottle]);
  await tx.query(
    `select private.add_lot($1, 10, 1000, 'purchase', 'purchase', p_received_at => '2026-01-01'::timestamptz)`,
    [bottle],
  );
  await tx.query(
    `select private.add_lot($1, 10, 1200, 'purchase', 'purchase', p_received_at => '2026-02-01'::timestamptz)`,
    [bottle],
  );
  const lots = (
    await tx.query<{ id: string }>(`select id from public.stock_lots where variant_id = $1 order by received_at`, [
      bottle,
    ])
  ).rows.map((r) => r.id);
  return { bottle, decant, lotA: lots[0], lotB: lots[1] };
}

async function openSession(tx: Transaction, role: Exclude<Role, "anon"> = "cashier", amount = 1000) {
  await become(tx, role);
  const r = await tx.query<{ id: string }>(`select public.open_cash_session($1) as id`, [amount]);
  return r.rows[0].id;
}

type InvoiceResult = { id: string; code: string; total: string; tax: string; change: string; balance: string };

async function invoice(tx: Transaction, payload: Record<string, unknown>) {
  const r = await tx.query<{ r: InvoiceResult }>(`select public.create_invoice($1) as r`, [JSON.stringify(payload)]);
  return r.rows[0].r;
}

const remaining = async (tx: Transaction, lot: string) => {
  await become(tx, "postgres");
  const r = await tx.query<{ ml: string }>(`select remaining_ml as ml from public.stock_lots where id = $1`, [lot]);
  return Number(r.rows[0].ml);
};

describe("Venta con PEPS (ejemplo del documento)", () => {
  it("vender 10 a RD$ 1,800 da RD$ 8,000 de ganancia; cada línea guarda su lote y costo", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle, lotA } = await setup(tx, { tax: 0 });
      await openSession(tx);
      const inv = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 10 }],
        payments: [{ method: "cash", amount: 18000 }],
      });
      expect(inv.code).toBe("F-000001");
      expect(Number(inv.total)).toBe(18000);

      await become(tx, "postgres");
      const lots = await tx.query<{ lot_id: string; quantity_ml: string; cost: string }>(
        `select l.lot_id, l.quantity_ml, l.cost from public.invoice_item_lots l
         join public.invoice_items it on it.id = l.invoice_item_id where it.invoice_id = $1`,
        [inv.id],
      );
      expect(lots.rows).toHaveLength(1);
      expect(lots.rows[0].lot_id).toBe(lotA);
      expect(Number(lots.rows[0].cost)).toBe(10000);

      await become(tx, "admin");
      const m = await tx.query<{ profit: string; net_sales: string; cost: string }>(
        `select profit, net_sales, cost from public.invoice_margins where invoice_id = $1`,
        [inv.id],
      );
      expect(Number(m.rows[0].profit)).toBe(8000);
    });
  });

  it("una línea que cruza dos lotes guarda dos consumos", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx, { tax: 0 });
      await openSession(tx);
      const inv = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 15 }],
        payments: [{ method: "card", amount: 27000 }],
      });
      await become(tx, "postgres");
      const r = await tx.query<{ n: string; cost: string }>(
        `select count(*) as n, sum(l.cost) as cost from public.invoice_item_lots l
         join public.invoice_items it on it.id = l.invoice_item_id where it.invoice_id = $1`,
        [inv.id],
      );
      expect(Number(r.rows[0].n)).toBe(2);
      expect(Number(r.rows[0].cost)).toBe(16000);
    });
  });

  it("ITBIS incluido: el total no cambia y el impuesto se desglosa", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx, { tax: 18 });
      await openSession(tx);
      const inv = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 1 }],
        payments: [{ method: "cash", amount: 2000 }],
      });
      expect(Number(inv.total)).toBe(1800);
      expect(Number(inv.tax)).toBe(274.58);
      expect(Number(inv.change)).toBe(200);
    });
  });
});

describe("Envío", () => {
  it("el envío se suma al total sin ITBIS y no cambia la ganancia", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx, { tax: 18 });
      await openSession(tx, "admin");
      const inv = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 1 }],
        shipping_cost: 250,
        payments: [{ method: "cash", amount: 2050 }],
      });
      expect(Number(inv.total)).toBe(2050);
      expect(Number(inv.tax)).toBe(274.58);
      const m = await tx.query<{ net_sales: string }>(
        `select net_sales from public.invoice_margins where invoice_id = $1`,
        [inv.id],
      );
      expect(Number(m.rows[0].net_sales)).toBe(1525.42);
    });
  });
});

describe("Numeración y stock", () => {
  it("numeración consecutiva; una venta fallida no consume número", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx);
      await openSession(tx);
      const a = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 1 }],
        payments: [{ method: "cash", amount: 1800 }],
      });
      await tx.exec("savepoint s");
      const err = await errorOf(
        invoice(tx, { items: [{ variant_id: bottle, quantity: 50 }], payments: [{ method: "cash", amount: 90000 }] }),
      );
      await tx.exec("rollback to savepoint s");
      expect(err).toBe("insufficient_stock");
      const b = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 1 }],
        payments: [{ method: "cash", amount: 1800 }],
      });
      expect([a.code, b.code]).toEqual(["F-000001", "F-000002"]);
    });
  });

  it("sin caja abierta no se factura", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx);
      await become(tx, "cashier");
      const err = await errorOf(invoice(tx, { items: [{ variant_id: bottle, quantity: 1 }] }));
      expect(err).toMatch(/Abre la caja/);
    });
  });

  it("un cliente o anónimo no puede facturar", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx);
      await become(tx, "customer");
      expect(await errorOf(invoice(tx, { items: [{ variant_id: bottle, quantity: 1 }] }))).toMatch(
        /permission denied|No tienes permiso/,
      );
    });
  });

  it("decant descuenta ml del frasco madre; ml sueltos también", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle, decant, lotA } = await setup(tx, { tax: 0 });
      await openSession(tx);
      const inv = await invoice(tx, {
        items: [
          { variant_id: decant, quantity: 2 },
          { variant_id: bottle, sale_unit: "ml", quantity: 15 },
        ],
        payments: [{ method: "cash", amount: 1070 }],
      });
      // 2 × 400 + 15 ml × 18 = 1,070
      expect(Number(inv.total)).toBe(1070);
      expect(await remaining(tx, lotA)).toBe(1000 - 35);
    });
  });
});

describe("Pagos, crédito y descuentos", () => {
  it("pago mixto: tarjeta + efectivo con vuelto", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx);
      await openSession(tx);
      const inv = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 2 }],
        payments: [
          { method: "card", amount: 1000, reference: "1234" },
          { method: "cash", amount: 3000 },
        ],
      });
      expect(Number(inv.change)).toBe(400);
      expect(Number(inv.balance)).toBe(0);
      const p = await tx.query<{ method: string; amount: string; tendered: string | null }>(
        `select method, amount, tendered from public.payments where invoice_id = $1 order by method`,
        [inv.id],
      );
      expect(p.rows.map((r) => [r.method, Number(r.amount)])).toEqual([
        ["card", 1000],
        ["cash", 2600],
      ]);
    });
  });

  it("crédito: exige cliente; luego se abona", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx);
      await openSession(tx);
      await tx.exec("savepoint s");
      expect(await errorOf(invoice(tx, { items: [{ variant_id: bottle, quantity: 1 }] }))).toMatch(/cliente/);
      await tx.exec("rollback to savepoint s");

      const inv = await invoice(tx, {
        customer: { name: "Cliente Crédito", phone: "809-555-0101" },
        items: [{ variant_id: bottle, quantity: 1 }],
        payments: [{ method: "cash", amount: 500 }],
      });
      expect(Number(inv.balance)).toBe(1300);
      const r = await tx.query<{ r: { balance: number } }>(
        `select public.add_invoice_payment($1, 'transfer', 1300, 'TRX-1') as r`,
        [inv.id],
      );
      expect(Number(r.rows[0].r.balance)).toBe(0);
      await tx.exec("savepoint t");
      expect(await errorOf(tx.query(`select public.add_invoice_payment($1, 'cash', 1)`, [inv.id]))).toMatch(/saldo/);
      await tx.exec("rollback to savepoint t");
    });
  });

  it("descuentos: el cajero sin permiso no puede; el administrador sí y queda registrado", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx, { tax: 0 });
      await openSession(tx, "cashier");
      await tx.exec("savepoint s");
      expect(await errorOf(invoice(tx, { items: [{ variant_id: bottle, quantity: 1, discount: 100 }] }))).toMatch(
        /descuentos/,
      );
      await tx.exec("rollback to savepoint s");

      await openSession(tx, "admin");
      const inv = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 2, discount: 100 }],
        invoice_discount: 200,
        discount_reason: "Cliente frecuente",
        payments: [{ method: "cash", amount: 3300 }],
      });
      expect(Number(inv.total)).toBe(3300);
      const r = await tx.query<{ discount_by: string }>(`select discount_by from public.invoices where id = $1`, [
        inv.id,
      ]);
      expect(r.rows[0].discount_by).toBe(TEST_USERS.admin);
    });
  });

  it("precio mayorista solo con cliente mayorista, por escala de cantidad", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx, { tax: 0 });
      const c = await tx.query<{ id: string }>(
        `insert into public.customers (full_name, phone, customer_type) values ('Mayorista SRL', '8095550199', 'wholesale') returning id`,
      );
      await openSession(tx);
      await tx.exec("savepoint s");
      expect(
        await errorOf(invoice(tx, { price_list: "wholesale", items: [{ variant_id: bottle, quantity: 6 }] })),
      ).toMatch(/mayorista/);
      await tx.exec("rollback to savepoint s");
      const inv = await invoice(tx, {
        price_list: "wholesale",
        customer_id: c.rows[0].id,
        items: [{ variant_id: bottle, quantity: 6 }],
        payments: [{ method: "transfer", amount: 9000 }],
      });
      expect(Number(inv.total)).toBe(9000);
    });
  });
});

describe("Anulaciones y devoluciones", () => {
  it("anular devuelve el stock al lote original, reembolsa y queda auditado", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle, lotA, lotB } = await setup(tx);
      await openSession(tx, "cashier");
      const inv = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 12 }],
        payments: [{ method: "cash", amount: 21600 }],
      });
      expect(await remaining(tx, lotA)).toBe(0);
      expect(await remaining(tx, lotB)).toBe(800);

      await become(tx, "cashier");
      await tx.exec("savepoint s");
      expect(await errorOf(tx.query(`select public.void_invoice($1, 'Error de digitación')`, [inv.id]))).toMatch(
        /permiso/,
      );
      await tx.exec("rollback to savepoint s");

      await openSession(tx, "admin", 0);
      await tx.query(`select public.void_invoice($1, 'Error de digitación')`, [inv.id]);
      expect(await remaining(tx, lotA)).toBe(1000);
      expect(await remaining(tx, lotB)).toBe(1000);

      const r = await tx.query<{ status: string; balance: string; paid_total: string }>(
        `select status, balance, paid_total from public.invoices where id = $1`,
        [inv.id],
      );
      expect(r.rows[0]).toMatchObject({ status: "voided" });
      const refunds = await tx.query<{ amount: string }>(
        `select amount from public.payments where invoice_id = $1 and kind = 'refund'`,
        [inv.id],
      );
      expect(Number(refunds.rows[0].amount)).toBe(-21600);
      const audit = await tx.query(
        `select 1 from public.audit_log where table_name = 'invoices' and record_id = $1 and new_data ->> 'status' = 'voided'`,
        [inv.id],
      );
      expect(audit.rows).toHaveLength(1);
      // Nunca se borra.
      await tx.exec("savepoint d");
      expect(await errorOf(tx.query(`delete from public.invoices where id = $1`, [inv.id]))).not.toBeNull();
      await tx.exec("rollback to savepoint d");
    });
  });

  it("devolución parcial: nota D-000001, stock al lote y reembolso proporcional", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle, lotA } = await setup(tx, { tax: 0 });
      await openSession(tx, "admin");
      const inv = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 4 }],
        invoice_discount: 720,
        payments: [{ method: "cash", amount: 6480 }],
      });
      const item = (
        await tx.query<{ id: string }>(`select id from public.invoice_items where invoice_id = $1`, [inv.id])
      ).rows[0].id;
      const r = await tx.query<{ r: { code: string; total: number; refund: number } }>(
        `select public.return_invoice_items($1) as r`,
        [
          JSON.stringify({
            invoice_id: inv.id,
            reason: "Cliente cambió de idea",
            items: [{ invoice_item_id: item, quantity: 1 }],
          }),
        ],
      );
      expect(r.rows[0].r.code).toBe("D-000001");
      // (6,480 / 4) = 1,620 por frasco con el descuento general repartido.
      expect(Number(r.rows[0].r.refund)).toBe(1620);
      expect(await remaining(tx, lotA)).toBe(700);

      await become(tx, "admin");
      const inv2 = await tx.query<{ refunded_total: string; paid_total: string; balance: string }>(
        `select refunded_total, paid_total, balance from public.invoices where id = $1`,
        [inv.id],
      );
      expect(inv2.rows[0]).toEqual({ refunded_total: "1620.00", paid_total: "4860.00", balance: "0.00" });

      // No se puede devolver más de lo vendido.
      await tx.exec("savepoint s");
      expect(
        await errorOf(
          tx.query(`select public.return_invoice_items($1)`, [
            JSON.stringify({ invoice_id: inv.id, reason: "Otra vez", items: [{ invoice_item_id: item, quantity: 4 }] }),
          ]),
        ),
      ).toMatch(/inválida/);
      await tx.exec("rollback to savepoint s");
    });
  });

  it("devolución de una venta a crédito rebaja primero el saldo", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx, { tax: 0 });
      await openSession(tx, "admin");
      const inv = await invoice(tx, {
        customer: { name: "Cliente Crédito", phone: "8095550102" },
        items: [{ variant_id: bottle, quantity: 2 }],
        payments: [{ method: "cash", amount: 1000 }],
      });
      const item = (
        await tx.query<{ id: string }>(`select id from public.invoice_items where invoice_id = $1`, [inv.id])
      ).rows[0].id;
      const r = await tx.query<{ r: { refund: number; applied: number } }>(
        `select public.return_invoice_items($1) as r`,
        [JSON.stringify({ invoice_id: inv.id, reason: "Defecto", items: [{ invoice_item_id: item, quantity: 1 }] })],
      );
      expect(Number(r.rows[0].r.applied)).toBe(1800);
      expect(Number(r.rows[0].r.refund)).toBe(0);
    });
  });
});

describe("Caja", () => {
  it("cierre: efectivo esperado = fondo + cobros en efectivo − devoluciones", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx, { tax: 0 });
      await openSession(tx, "admin", 2000);
      await tx.exec("savepoint s");
      expect(await errorOf(tx.query(`select public.open_cash_session(0)`))).toMatch(/Ya tienes una caja abierta/);
      await tx.exec("rollback to savepoint s");
      await invoice(tx, { items: [{ variant_id: bottle, quantity: 1 }], payments: [{ method: "cash", amount: 2000 }] });
      await invoice(tx, { items: [{ variant_id: bottle, quantity: 1 }], payments: [{ method: "card", amount: 1800 }] });
      const inv = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 1 }],
        payments: [{ method: "cash", amount: 1800 }],
      });
      await tx.query(`select public.void_invoice($1, 'Prueba de cierre')`, [inv.id]);

      const r = await tx.query<{ r: Record<string, number> }>(
        `select public.close_cash_session(3750, 'Faltan 50') as r`,
      );
      const rep = r.rows[0].r;
      expect(Number(rep.cash)).toBe(3600);
      expect(Number(rep.card)).toBe(1800);
      expect(Number(rep.refunds_cash)).toBe(1800);
      expect(Number(rep.expected_cash)).toBe(3800);
      expect(Number(rep.difference)).toBe(-50);
      expect(Number(rep.sales_count)).toBe(2);
      expect(Number(rep.voided_count)).toBe(1);
    });
  });
});

describe("Pedidos web convertidos en factura", () => {
  it("un pedido se factura una sola vez y queda entregado si es retiro en tienda", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx, { tax: 0 });
      const o = await tx.query<{ r: { id: string } }>(`select public.create_order($1) as r`, [
        JSON.stringify({
          customer: { name: "María Pérez", phone: "8095550000" },
          delivery: { method: "pickup" },
          items: [{ variant_id: bottle, quantity: 2 }],
        }),
      ]);
      const orderId = o.rows[0].r.id;
      await openSession(tx);
      const inv = await invoice(tx, {
        order_id: orderId,
        items: [{ variant_id: bottle, quantity: 2 }],
        payments: [{ method: "cash", amount: 3600 }],
      });
      await become(tx, "postgres");
      const ord = await tx.query<{ status: string; invoice_id: string }>(
        `select status, invoice_id from public.orders where id = $1`,
        [orderId],
      );
      expect(ord.rows[0]).toEqual({ status: "delivered", invoice_id: inv.id });
      const i = await tx.query<{ customer_name: string }>(`select customer_name from public.invoices where id = $1`, [
        inv.id,
      ]);
      expect(i.rows[0].customer_name).toBe("María Pérez");

      await become(tx, "cashier");
      expect(await errorOf(invoice(tx, { order_id: orderId, items: [{ variant_id: bottle, quantity: 1 }] }))).toMatch(
        /ya fue facturado/,
      );
    });
  });
});

describe("Los costos no llegan al cajero", () => {
  it("el cajero no lee consumos por lote ni márgenes; el administrador sí", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx);
      await openSession(tx);
      const inv = await invoice(tx, {
        items: [{ variant_id: bottle, quantity: 1 }],
        payments: [{ method: "cash", amount: 1800 }],
      });
      await tx.exec("savepoint l");
      expect(await errorOf(tx.query(`select * from public.invoice_item_lots`))).toMatch(/permission denied/);
      await tx.exec("rollback to savepoint l");
      const m = await tx.query(`select * from public.invoice_margins where invoice_id = $1`, [inv.id]);
      expect(m.rows).toHaveLength(0);
      // Pero sí ve la factura y sus líneas.
      const it = await tx.query(`select * from public.invoice_items where invoice_id = $1`, [inv.id]);
      expect(it.rows).toHaveLength(1);
      // Y no puede escribir directo.
      await tx.exec("savepoint s");
      expect(await errorOf(tx.query(`update public.invoices set total = 1 where id = $1`, [inv.id]))).toMatch(
        /permission denied/,
      );
      await tx.exec("rollback to savepoint s");

      await become(tx, "admin");
      const m2 = await tx.query(`select * from public.invoice_margins where invoice_id = $1`, [inv.id]);
      expect(m2.rows).toHaveLength(1);
    });
  });

  it("un cliente no ve facturas ajenas ni la caja", async () => {
    await as(db, "postgres", async (tx) => {
      const { bottle } = await setup(tx);
      await openSession(tx);
      await invoice(tx, { items: [{ variant_id: bottle, quantity: 1 }], payments: [{ method: "cash", amount: 1800 }] });
      await become(tx, "customer");
      expect((await tx.query(`select * from public.invoices`)).rows).toHaveLength(0);
      expect((await tx.query(`select * from public.cash_sessions`)).rows).toHaveLength(0);
      expect((await tx.query(`select * from public.payments`)).rows).toHaveLength(0);
    });
  });
});
