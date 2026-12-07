import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { as, createTestDb, errorOf } from "./harness";

let db: PGlite;
let payload: string;
let bottle: string;

beforeAll(async () => {
  db = await createTestDb();
  const { rows } = await db.query<{ id: string; sku: string }>(
    "select id, sku from public.product_variants where sku in ('L7-NDP-100', 'L7-NDP-100-D5')",
  );
  bottle = rows.find(({ sku }) => sku === "L7-NDP-100")!.id;
  expect(rows).toHaveLength(2);
  payload = JSON.stringify({
    customer: { name: "Cliente de prueba", phone: "8095556789" },
    delivery: { method: "pickup" },
    items: rows.map(({ id }) => ({ variant_id: id, quantity: 1 })),
    card_closed: true,
    scheduled: true,
  });
});

afterAll(() => db?.close());

const startSql = "select public.start_azul_payment($1::jsonb, $2, $3, 'test-mid', 'test-dop') as result";

it("retiro fuera de horario, recotización sin pedido, reserva compartida y aprobación idempotente", async () => {
  await as(db, "postgres", async (tx) => {
    await tx.exec("update public.store_settings set allow_scheduled_orders = false");
    const original = (await tx.query("select count(*) from public.orders")).rows;
    const stock = () => tx.query<{ bottles: number }>("select public.variant_available($1) as bottles", [bottle]);
    const before = Number((await stock()).rows[0].bottles);
    const id = randomUUID();
    const quote = await tx.query<{ result: { changed: number } }>(startSql, [payload, id, 1]);
    const amount = quote.rows[0].result.changed;
    expect(amount).toBeGreaterThan(650000);
    expect((await tx.query("select count(*) from public.orders")).rows).toEqual(original);
    const start = await tx.query<{ result: { reference: string } }>(startSql, [payload, id, amount]);
    const reference = start.rows[0].result.reference;
    expect((await tx.query(startSql, [payload, id, amount])).rows[0]).toEqual({ result: { existing: true } });
    expect(Number((await stock()).rows[0].bottles)).toBe(before - 2);
    const resolve = "select public.resolve_azul_payment($1, $2, $3, 'paid', '123456789012')";
    await tx.query(resolve, [id, reference, amount]);
    await tx.query(resolve, [id, reference, amount]);
    expect(Number((await stock()).rows[0].bottles)).toBe(before - 2);
    expect(
      (
        await tx.query(
          "select a.status as payment, o.status, o.scheduled from private.azul_attempts a join public.orders o on o.id = a.order_id where a.id = $1",
          [id],
        )
      ).rows[0],
    ).toEqual({ payment: "paid", status: "confirmed", scheduled: true });
    expect(
      Number(
        (await tx.query<{ count: number }>("select count(*) from public.stock_movements where ref_type = 'azul_order'"))
          .rows[0].count,
      ),
    ).toBe(2);
  });
});

it.each(["declined", "cancelled"])(
  "revierte la reserva y permite un nuevo intento tras %s definitivo",
  async (status) => {
    await as(db, "postgres", async (tx) => {
      const id = randomUUID();
      const before = (await tx.query("select public.variant_available($1) as stock", [bottle])).rows;
      const quote = await tx.query<{ result: { changed: number } }>(startSql, [payload, id, 1]);
      const amount = quote.rows[0].result.changed;
      const started = await tx.query<{ result: { reference: string } }>(startSql, [payload, id, amount]);
      const reference = started.rows[0].result.reference;
      const resolve = "select public.resolve_azul_payment($1, $2, $3, $4)";
      await tx.query(resolve, [id, reference, amount, status]);
      await tx.query(resolve, [id, reference, amount, status]);
      expect((await tx.query("select public.variant_available($1) as stock", [bottle])).rows).toEqual(before);
      expect(
        (await tx.query<{ result: { reference: string } }>(startSql, [payload, randomUUID(), amount])).rows[0].result
          .reference,
      ).not.toBe(reference);
    });
  },
);

it("rechaza stock insuficiente y oculta las operaciones a clientes anónimos", async () => {
  const unavailable = JSON.parse(payload);
  unavailable.items = [{ variant_id: bottle, quantity: 999 }];
  expect(
    await as(db, "service", (tx) =>
      errorOf(tx.query(startSql, [JSON.stringify(unavailable), randomUUID(), 999 * 650000])),
    ),
  ).toBe("out_of_stock");
  expect(
    await as(db, "anon", (tx) => errorOf(tx.query("select public.azul_payment_status($1)", [randomUUID()]))),
  ).toContain("permission denied");
});
