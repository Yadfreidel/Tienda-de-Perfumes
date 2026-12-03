/**
 * Mayoreo: solicitudes y aprobación, pedidos web por escala, crédito y cuentas por cobrar.
 * Cada prueba corre en una transacción que se revierte.
 */
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, become, createTestDb, errorOf, TEST_USERS } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});

const APPLICATION = {
  business_name: "Perfumería El Sol",
  contact_name: "Ana Gómez",
  phone: "809-555-0303",
  rnc: "131000001",
  city: "Santiago",
  business_type: "tienda",
  monthly_volume: "24-50",
  message: "Queremos revender sus perfumes árabes.",
};

/** Dos frascos con escalas: A 1,800 (6+ 1,500; 12+ 1,400) y B 1,000 (6+ 900). 20 unidades de cada uno. */
async function products(tx: Transaction) {
  await become(tx, "postgres");
  await tx.query(`update public.store_settings set tax_rate = 0, wholesale_min_qty = 6`);
  const p = await tx.query<{ id: string }>(
    `insert into public.products (slug, name) values ('prueba-mayoreo', 'Prueba Mayoreo') returning id`,
  );
  const mk = async (sku: string, size: number, price: number) =>
    (
      await tx.query<{ id: string }>(
        `insert into public.product_variants (product_id, sku, kind, size_ml, retail_price)
         values ($1, $2, 'bottle', $3, $4) returning id`,
        [p.rows[0].id, sku, size, price],
      )
    ).rows[0].id;
  const a = await mk("T-MAY-A", 100, 1800);
  const b = await mk("T-MAY-B", 50, 1000);
  await tx.query(
    `insert into public.price_tiers (variant_id, min_qty, max_qty, unit_price) values
       ($1, 6, 11, 1500), ($1, 12, null, 1400), ($2, 6, null, 900)`,
    [a, b],
  );
  await tx.query(`select private.add_lot($1, 20, 1000, 'purchase', 'purchase')`, [a]);
  await tx.query(`select private.add_lot($1, 20, 500, 'purchase', 'purchase')`, [b]);
  return { a, b };
}

const order = (
  tx: Transaction,
  items: { variant_id: string; quantity: number }[],
  opts: { kind?: string; user?: string | null } = {},
) =>
  tx.query<{ r: { id: string; kind: string; total: string; items: { unit_price: string; quantity: number }[] } }>(
    `select public.create_order($1) as r`,
    [
      JSON.stringify({
        customer: { name: "Ana Gómez", phone: "8095550303" },
        delivery: { method: "pickup" },
        items,
        kind: opts.kind ?? "wholesale",
        user_id: opts.user ?? null,
      }),
    ],
  );

describe("Solicitud de cuenta mayorista", () => {
  it("el cliente solicita una vez; la ve solo él y quien gestiona clientes", async () => {
    await as(db, "postgres", async (tx) => {
      await become(tx, "customer");
      const r = await tx.query<{ id: string }>(`select public.apply_wholesale($1) as id`, [
        JSON.stringify(APPLICATION),
      ]);
      expect(r.rows[0].id).toBeTruthy();

      await tx.exec("savepoint s");
      expect(await errorOf(tx.query(`select public.apply_wholesale($1)`, [JSON.stringify(APPLICATION)]))).toMatch(
        /en revisión/,
      );
      await tx.exec("rollback to savepoint s");

      expect((await tx.query(`select * from public.wholesale_applications`)).rows).toHaveLength(1);
      await become(tx, "cashier");
      expect((await tx.query(`select * from public.wholesale_applications`)).rows).toHaveLength(0);
      await become(tx, "admin");
      expect((await tx.query(`select * from public.wholesale_applications`)).rows).toHaveLength(1);
    });
  });

  it("un visitante sin cuenta no puede solicitar", async () => {
    await as(db, "anon", async (tx) => {
      expect(await errorOf(tx.query(`select public.apply_wholesale('{}')`))).toMatch(/permission denied/);
    });
  });

  it("aprobar: rol mayorista, cliente mayorista con crédito y auditoría; el cajero no puede", async () => {
    await as(db, "postgres", async (tx) => {
      await become(tx, "customer");
      const id = (
        await tx.query<{ id: string }>(`select public.apply_wholesale($1) as id`, [JSON.stringify(APPLICATION)])
      ).rows[0].id;

      await become(tx, "cashier");
      await tx.exec("savepoint s");
      expect(await errorOf(tx.query(`select public.review_wholesale_application($1, true)`, [id]))).toMatch(/permiso/);
      await tx.exec("rollback to savepoint s");

      await become(tx, "admin");
      const r = await tx.query<{ r: { status: string; customer_id: string } }>(
        `select public.review_wholesale_application($1, true, 'Bienvenidos', 5000, 15) as r`,
        [id],
      );
      expect(r.rows[0].r.status).toBe("approved");

      await become(tx, "postgres");
      const roles = await tx.query(`select 1 from public.user_roles where user_id = $1 and role_code = 'wholesale'`, [
        TEST_USERS.customer,
      ]);
      expect(roles.rows).toHaveLength(1);
      const c = await tx.query<{ customer_type: string; credit_limit: string; credit_days: number; user_id: string }>(
        `select customer_type, credit_limit, credit_days, user_id from public.customers where id = $1`,
        [r.rows[0].r.customer_id],
      );
      expect(c.rows[0]).toEqual({
        customer_type: "wholesale",
        credit_limit: "5000.00",
        credit_days: 15,
        user_id: TEST_USERS.customer,
      });
      const audit = await tx.query(
        `select 1 from public.audit_log where table_name = 'wholesale_applications' and record_id = $1`,
        [id],
      );
      expect(audit.rows.length).toBeGreaterThan(0);

      // Ya es mayorista: no puede volver a solicitar.
      await become(tx, "customer");
      expect(await errorOf(tx.query(`select public.apply_wholesale($1)`, [JSON.stringify(APPLICATION)]))).toMatch(
        /ya es mayorista/,
      );
    });
  });

  it("rechazar no da el rol", async () => {
    await as(db, "postgres", async (tx) => {
      await become(tx, "customer");
      const id = (
        await tx.query<{ id: string }>(`select public.apply_wholesale($1) as id`, [JSON.stringify(APPLICATION)])
      ).rows[0].id;
      await become(tx, "admin");
      await tx.query(`select public.review_wholesale_application($1, false, 'Sin RNC válido')`, [id]);
      await become(tx, "postgres");
      const roles = await tx.query(`select 1 from public.user_roles where user_id = $1 and role_code = 'wholesale'`, [
        TEST_USERS.customer,
      ]);
      expect(roles.rows).toHaveLength(0);
    });
  });
});

describe("Pedido web mayorista", () => {
  it("la escala se elige por el total de unidades del pedido (mezcla de productos)", async () => {
    await as(db, "postgres", async (tx) => {
      const { a, b } = await products(tx);
      const r = await order(
        tx,
        [
          { variant_id: a, quantity: 4 },
          { variant_id: b, quantity: 2 },
        ],
        { user: TEST_USERS.wholesale },
      );
      expect(r.rows[0].r.kind).toBe("wholesale");
      // 6 unidades en total: A a 1,500 y B a 900.
      expect(Number(r.rows[0].r.total)).toBe(4 * 1500 + 2 * 900);
    });
  });

  it("12 o más unidades bajan a la siguiente escala", async () => {
    await as(db, "postgres", async (tx) => {
      const { a } = await products(tx);
      const r = await order(tx, [{ variant_id: a, quantity: 12 }], { user: TEST_USERS.wholesale });
      expect(Number(r.rows[0].r.total)).toBe(12 * 1400);
    });
  });

  it("menos del mínimo se rechaza", async () => {
    await as(db, "postgres", async (tx) => {
      const { a } = await products(tx);
      expect(await errorOf(order(tx, [{ variant_id: a, quantity: 5 }], { user: TEST_USERS.wholesale }))).toBe(
        "wholesale_min_qty",
      );
    });
  });

  it("un cliente no aprobado no compra al por mayor, salvo que el mayoreo sea público", async () => {
    await as(db, "postgres", async (tx) => {
      const { a } = await products(tx);
      await tx.exec("savepoint s");
      expect(await errorOf(order(tx, [{ variant_id: a, quantity: 6 }], { user: TEST_USERS.customer }))).toBe(
        "wholesale_not_allowed",
      );
      await tx.exec("rollback to savepoint s");
      await tx.exec("savepoint t");
      expect(await errorOf(order(tx, [{ variant_id: a, quantity: 6 }], { user: null }))).toBe("wholesale_not_allowed");
      await tx.exec("rollback to savepoint t");

      await tx.query(`update public.store_settings set wholesale_public = true`);
      const r = await order(tx, [{ variant_id: a, quantity: 6 }], { user: null });
      expect(Number(r.rows[0].r.total)).toBe(6 * 1500);
    });
  });

  it("el pedido al detalle sigue con precio de detalle", async () => {
    await as(db, "postgres", async (tx) => {
      const { a } = await products(tx);
      const r = await order(tx, [{ variant_id: a, quantity: 12 }], { kind: "retail", user: TEST_USERS.wholesale });
      expect(Number(r.rows[0].r.total)).toBe(12 * 1800);
    });
  });
});

describe("Crédito y cuentas por cobrar", () => {
  async function creditCustomer(tx: Transaction, limit: number | null, days = 15) {
    await become(tx, "postgres");
    const c = await tx.query<{ id: string }>(
      `insert into public.customers (full_name, phone, customer_type, credit_limit, credit_days, user_id)
       values ('Mayorista Crédito', '8095550404', 'wholesale', $1, $2, $3) returning id`,
      [limit, days, TEST_USERS.wholesale],
    );
    return c.rows[0].id;
  }

  async function sell(tx: Transaction, customer: string, variant: string, qty: number, cash: number) {
    const r = await tx.query<{ r: { id: string; balance: string } }>(`select public.create_invoice($1) as r`, [
      JSON.stringify({
        customer_id: customer,
        items: [{ variant_id: variant, quantity: qty }],
        payments: cash > 0 ? [{ method: "cash", amount: cash }] : [],
      }),
    ]);
    return r.rows[0].r;
  }

  it("el cajero no puede dar crédito ni mayoreo; el administrador sí", async () => {
    await as(db, "postgres", async (tx) => {
      const id = await creditCustomer(tx, null);
      await become(tx, "cashier");
      await tx.exec("savepoint s");
      expect(await errorOf(tx.query(`update public.customers set credit_limit = 99999 where id = $1`, [id]))).toMatch(
        /administrador/,
      );
      await tx.exec("rollback to savepoint s");
      await tx.exec("savepoint t");
      expect(
        await errorOf(
          tx.query(
            `insert into public.customers (full_name, phone, customer_type) values ('X', '8090000001', 'wholesale')`,
          ),
        ),
      ).toMatch(/administrador/);
      await tx.exec("rollback to savepoint t");
      // Datos de contacto sí.
      await tx.query(`update public.customers set email = 'x@y.com' where id = $1`, [id]);

      await become(tx, "admin");
      await tx.query(`update public.customers set credit_limit = 99999 where id = $1`, [id]);
    });
  });

  it("límite de crédito y vencimiento según el plazo del cliente", async () => {
    await as(db, "postgres", async (tx) => {
      const { a } = await products(tx);
      const customer = await creditCustomer(tx, 2000, 15);
      await become(tx, "cashier");
      await tx.query(`select public.open_cash_session(0)`);
      const first = await sell(tx, customer, a, 1, 0);
      expect(Number(first.balance)).toBe(1800);

      await tx.exec("savepoint s");
      expect(await errorOf(sell(tx, customer, a, 1, 0))).toMatch(/límite de crédito.*200/);
      await tx.exec("rollback to savepoint s");

      const due = await tx.query<{ days: number }>(
        `select (due_date - (now() at time zone 'America/Santo_Domingo')::date) as days from public.invoices where id = $1`,
        [first.id],
      );
      expect(due.rows[0].days).toBe(15);
    });
  });

  it("abono por cliente: se aplica a la factura más vieja primero", async () => {
    await as(db, "postgres", async (tx) => {
      const { a } = await products(tx);
      const customer = await creditCustomer(tx, null);
      await become(tx, "cashier");
      await tx.query(`select public.open_cash_session(0)`);
      const old = await sell(tx, customer, a, 1, 500); // saldo 1,300
      const recent = await sell(tx, customer, a, 1, 0); // saldo 1,800
      await become(tx, "postgres");
      await tx.query(`update public.invoices set due_date = due_date - 10 where id = $1`, [old.id]);

      await become(tx, "cashier");
      const r = await tx.query<{ r: { applied: { code: string; amount: number }[]; balance: number } }>(
        `select public.add_customer_payment($1, 'transfer', 2000, 'TRX-9') as r`,
        [customer],
      );
      expect(r.rows[0].r.applied.map((x) => Number(x.amount))).toEqual([1300, 700]);
      expect(Number(r.rows[0].r.balance)).toBe(1100);
      const b = await tx.query<{ balance: string }>(`select balance from public.invoices where id = $1`, [recent.id]);
      expect(Number(b.rows[0].balance)).toBe(1100);

      await tx.exec("savepoint s");
      expect(await errorOf(tx.query(`select public.add_customer_payment($1, 'cash', 5000)`, [customer]))).toMatch(
        /saldo/,
      );
      await tx.exec("rollback to savepoint s");
    });
  });

  it("antigüedad de saldos y el cliente ve solo su cuenta", async () => {
    await as(db, "postgres", async (tx) => {
      const { a } = await products(tx);
      const customer = await creditCustomer(tx, null, 30);
      await become(tx, "cashier");
      await tx.query(`select public.open_cash_session(0)`);
      const i1 = await sell(tx, customer, a, 1, 0);
      await sell(tx, customer, a, 1, 0);
      await become(tx, "postgres");
      // Una factura vencida hace 45 días.
      await tx.query(
        `update public.invoices set due_date = (now() at time zone 'America/Santo_Domingo')::date - 45 where id = $1`,
        [i1.id],
      );

      await become(tx, "admin");
      const r = await tx.query<Record<string, string>>(
        `select balance, overdue, bucket_current, bucket_31_60, max_days_overdue, open_invoices
         from public.customer_receivables where customer_id = $1`,
        [customer],
      );
      expect(r.rows[0]).toMatchObject({
        balance: "3600.00",
        overdue: "1800.00",
        bucket_current: "1800.00",
        bucket_31_60: "1800.00",
        max_days_overdue: 45,
        open_invoices: 2,
      });

      // El mayorista dueño de la cuenta ve su fila; otro cliente no.
      await become(tx, "wholesale");
      expect((await tx.query(`select * from public.customer_receivables`)).rows).toHaveLength(1);
      expect((await tx.query(`select * from public.invoices`)).rows).toHaveLength(2);
      await become(tx, "customer");
      expect((await tx.query(`select * from public.customer_receivables`)).rows).toHaveLength(0);
    });
  });

  it("en el POS la escala también usa el total del ticket", async () => {
    await as(db, "postgres", async (tx) => {
      const { a, b } = await products(tx);
      const customer = await creditCustomer(tx, null);
      await become(tx, "cashier");
      await tx.query(`select public.open_cash_session(0)`);
      const r = await tx.query<{ r: { total: string } }>(`select public.create_invoice($1) as r`, [
        JSON.stringify({
          price_list: "wholesale",
          customer_id: customer,
          items: [
            { variant_id: a, quantity: 4 },
            { variant_id: b, quantity: 2 },
          ],
          payments: [{ method: "transfer", amount: 7800 }],
        }),
      ]);
      expect(Number(r.rows[0].r.total)).toBe(4 * 1500 + 2 * 900);
    });
  });
});
