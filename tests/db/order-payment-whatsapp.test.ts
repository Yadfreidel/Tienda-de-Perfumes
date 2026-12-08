import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, become, createTestDb, errorOf, TEST_USERS } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});

async function createOrder(tx: Transaction, consent: boolean) {
  const variant = (await tx.query<{ id: string }>("select id from public.product_variants where sku='L7-OI-100'"))
    .rows[0].id;
  await tx.exec("set local role service_role");
  const payload = {
    customer: { name: "Laura de prueba", phone: "8095550101" },
    delivery: { method: "pickup" },
    items: [{ variant_id: variant, quantity: 1 }],
    whatsapp_opt_in: consent,
  };
  const { rows } = await tx.query<{ data: { id: string; total: number } }>(
    "select public.create_order_with_whatsapp($1) as data",
    [JSON.stringify(payload)],
  );
  await become(tx, "postgres");
  return { ...rows[0].data, variant };
}

async function confirm(tx: Transaction, order: { id: string; total: number }) {
  const { rows } = await tx.query<{ data: { status: string; receipt: boolean; invoice_id: string | null } }>(
    "select public.confirm_order_payment($1,'transfer',$2,'QA-REF-01') as data",
    [order.id, order.total],
  );
  return rows[0].data;
}

describe("confirmación manual y avisos de pedidos", () => {
  it("guarda el consentimiento y confirma una vez sin tocar caja, facturas ni existencias antes de POS", async () => {
    await as(db, "postgres", async (tx) => {
      const order = await createOrder(tx, true);
      const available = async () =>
        (await tx.query<{ count: number }>("select public.variant_available($1)::int as count", [order.variant]))
          .rows[0].count;
      const stock = await available();
      await become(tx, "cashier");
      expect(await confirm(tx, order)).toMatchObject({ status: "paid", receipt: true, invoice_id: null });
      expect(await confirm(tx, order)).toMatchObject({ status: "paid", receipt: true, invoice_id: null });
      await become(tx, "postgres");
      const payment = await tx.query(
        "select verified_by,verified_at from private.order_payment_confirmations where order_id=$1",
        [order.id],
      );
      expect(payment.rows).toHaveLength(1);
      expect(payment.rows[0]).toMatchObject({ verified_by: TEST_USERS.cashier });
      expect(await available()).toBe(stock);
      expect((await tx.query("select status,invoice_id from public.orders where id=$1", [order.id])).rows).toEqual([
        { status: "new", invoice_id: null },
      ]);
      expect(
        (
          await tx.query("select kind,state from public.order_whatsapp_outbox where order_id=$1 order by kind", [
            order.id,
          ])
        ).rows,
      ).toEqual([
        { kind: "paid", state: "pending" },
        { kind: "received", state: "pending" },
      ]);

      await become(tx, "cashier");
      await tx.query("select public.open_cash_session(0)");
      const input = { order_id: order.id, items: [{ variant_id: order.variant, quantity: 1 }], payments: [] };
      const result = await tx.query<{ data: { id: string; code: string; paid: number; balance: number } }>(
        "select public.create_invoice($1) as data",
        [JSON.stringify(input)],
      );
      const inv = result.rows[0].data;
      expect(inv).toMatchObject({ paid: order.total, balance: 0 });
      expect(inv.code).toMatch(/^F-/);
      await become(tx, "postgres");
      expect(await available()).toBe(stock - 1);
      expect(
        (
          await tx.query("select method,reference,amount::float as amount from public.payments where invoice_id=$1", [
            inv.id,
          ])
        ).rows,
      ).toEqual([{ method: "transfer", reference: "QA-REF-01", amount: order.total }]);
    });
  });

  it("registra el saldo solo una vez en la factura ya vinculada y respeta el pedido sin consentimiento", async () => {
    await as(db, "postgres", async (tx) => {
      const order = await createOrder(tx, false);
      await become(tx, "cashier");
      await tx.query("select public.open_cash_session(0)");
      const input = { order_id: order.id, items: [{ variant_id: order.variant, quantity: 1 }], payments: [] };
      const { rows } = await tx.query<{ data: { id: string } }>("select public.create_invoice($1) as data", [
        JSON.stringify(input),
      ]);
      const id = rows[0].data.id;
      expect(await confirm(tx, order)).toMatchObject({ status: "paid", receipt: false, invoice_id: id });
      expect(await confirm(tx, order)).toMatchObject({ status: "paid", invoice_id: id });
      await become(tx, "postgres");
      expect((await tx.query("select invoice_id from public.payments where invoice_id=$1", [id])).rows).toHaveLength(1);
      expect(
        (await tx.query("select * from public.order_whatsapp_outbox where order_id=$1", [order.id])).rows,
      ).toHaveLength(0);
    });
  });

  it("deniega la confirmación al cliente", async () => {
    await as(db, "postgres", async (tx) => {
      const order = await createOrder(tx, true);
      await become(tx, "customer");
      expect(await errorOf(confirm(tx, order))).toMatch(/No tienes permiso/);
    });
  });

  it("reclama un aviso una vez, bloquea el reintento incierto y exige confirmación para Entregado", async () => {
    await as(db, "postgres", async (tx) => {
      const order = await createOrder(tx, true);
      const { rows } = await tx.query<{ id: string; attempt_id: string }>(
        "select id,attempt_id from public.claim_order_whatsapp($1)",
        [order.id],
      );
      expect(rows).toHaveLength(1);
      expect((await tx.query("select * from public.claim_order_whatsapp($1)", [order.id])).rows).toHaveLength(0);
      await tx.query("update public.order_whatsapp_outbox set state='uncertain',sender_id='42' where id=$1", [
        rows[0].id,
      ]);
      await become(tx, "cashier");
      expect(
        (await tx.query<{ ok: boolean }>("select public.retry_order_whatsapp($1,'received') as ok", [order.id])).rows[0]
          .ok,
      ).toBe(false);
      await become(tx, "postgres");
      await tx.query("select public.record_order_whatsapp_status($1,'42','wamid.qa','sent')", [rows[0].attempt_id]);
      expect(
        (await tx.query("select state from public.order_whatsapp_outbox where id=$1", [rows[0].id])).rows[0],
      ).toEqual({ state: "sent" });
      await tx.query("select public.record_order_whatsapp_status($1,'42','wamid.qa','delivered')", [
        rows[0].attempt_id,
      ]);
      await tx.query("select public.record_order_whatsapp_status($1,'42','wamid.qa','failed')", [rows[0].attempt_id]);
      expect(
        (await tx.query("select state from public.order_whatsapp_outbox where id=$1", [rows[0].id])).rows[0],
      ).toEqual({ state: "delivered" });
    });
  });
});
