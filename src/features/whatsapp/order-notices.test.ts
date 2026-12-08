import { createHash, createHmac } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as receiveWebhook } from "@/app/api/whatsapp/route";
import { loadOrderReceipt, processOrderNotices } from "./order-notices";

const db = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => db }));
vi.mock("@/features/tienda/data", () => ({
  getStoreSettings: async () => ({
    business_name: "LIMEN 7 FRAGRANCES",
    currency_symbol: "RD$",
    timezone: "America/Santo_Domingo",
  }),
}));

type Job = {
  id: string;
  order_id: string;
  kind: "received" | "paid";
  state: string;
  attempt_id: string;
  sender_id?: string;
  document_pdf?: string;
  document_name?: string;
};
const orderId = "00000000-0000-4000-8000-000000000001";
const attempt = "00000000-0000-4000-8000-000000000002";
const upload = vi.fn<() => Promise<Response>>();
const send = vi.fn<() => Promise<Response>>();
const requests: { url: string; options: RequestInit }[] = [];
let job: Job;

function snapshot() {
  return {
    number: "L7-000024",
    customer: "Laura de prueba",
    phone: "8095550101",
    delivery: "pickup",
    fulfillment: "new",
    total: 3800,
    items: [{ name: "Oud Imperial", size: "100 ml", quantity: 1 }],
    payment: { status: job.kind === "paid" ? "paid" : "pending" },
    confirmation:
      job.kind === "paid"
        ? {
            invoice_id: null,
            method: "transfer",
            reference: "QA-REF",
            amount: 3800,
            verified_at: "2026-12-08T14:00:00Z",
          }
        : null,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  requests.length = 0;
  job = { id: "job", order_id: orderId, kind: "paid", state: "pending", attempt_id: attempt };
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123456");
  vi.stubEnv("WHATSAPP_GRAPH_VERSION", "v99.0");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token-de-prueba");
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "verify-de-prueba");
  vi.stubEnv("WHATSAPP_APP_SECRET", "firma-de-prueba");
  upload.mockImplementation(async () => Response.json({ id: "media-qa" }));
  send.mockImplementation(async () => Response.json({ messages: [{ id: "wamid.qa" }] }));
  vi.stubGlobal("fetch", async (url: string, options: RequestInit) => {
    requests.push({ url, options });
    return url.endsWith("/media") ? upload() : send();
  });
  db.rpc.mockImplementation(async (name: string, input: { p_state?: string }) => {
    if (name === "claim_order_whatsapp") {
      if (job.state !== "pending") return { data: [] };
      job.state = "preparing";
      return { data: [{ ...job }] };
    }
    if (name === "order_whatsapp_payload") return { data: snapshot() };
    if (name === "record_order_whatsapp_status") {
      job.state = input.p_state!;
      return { data: null };
    }
    throw new Error("RPC inesperado " + name);
  });
  db.from.mockImplementation(() => {
    let patch: Partial<Job> | undefined;
    const filters: Record<string, string> = {};
    return {
      update(value: Partial<Job>) {
        patch = value;
        return this;
      },
      eq(key: string, value: string) {
        filters[key] = value;
        return this;
      },
      select() {
        return this;
      },
      async maybeSingle() {
        if (patch) {
          if (filters.state !== job.state || filters.attempt_id !== job.attempt_id) return { data: null };
          Object.assign(job, patch);
          return { data: { id: job.id } };
        }
        return { data: { document_pdf: job.document_pdf } };
      },
    };
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const message = (index: number) =>
  JSON.parse(String(requests.filter((entry) => entry.url.endsWith("/messages"))[index].options.body));
const uploaded = async (index: number) => {
  const form = requests.filter((entry) => entry.url.endsWith("/media"))[index].options.body as FormData;
  const file = form.get("file") as File;
  return { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) };
};
const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

describe("envío transaccional por WhatsApp", () => {
  it("envía Pedido recibido al comprador con el pedido guardado y sin PDF", async () => {
    job.kind = "received";
    await processOrderNotices(orderId);
    expect(requests.map((entry) => entry.url)).toEqual(["https://graph.facebook.com/v99.0/123456/messages"]);
    expect(requests[0].options.headers).toMatchObject({ Authorization: "Bearer token-de-prueba" });
    const sent = message(0);
    expect(sent).toMatchObject({
      to: "18095550101",
      biz_opaque_callback_data: attempt,
      template: { name: "limen_pedido_recibido" },
    });
    expect(sent.template.components[0].parameters.map((entry: { text: string }) => entry.text)).toEqual([
      "LIMEN 7 FRAGRANCES",
      "Laura de prueba",
      "L7-000024",
      "Oud Imperial · 100 ml × 1",
      "Retiro en tienda",
      "RD$ 3,800.00",
      "Pendiente de verificación",
      "Te avisaremos por este medio cuando confirmemos el pago.",
    ]);
    expect(job.state).toBe("sent");
  });

  it("conserva el recibo real y reenvía los mismos bytes tras un rechazo confirmado", async () => {
    send.mockResolvedValueOnce(Response.json({ error: { code: 132000 } }, { status: 400 }));
    await processOrderNotices(orderId);
    expect(job.state).toBe("failed");
    const first = await uploaded(0);
    expect(first.name).toBe("Recibo-L7-000024.pdf");
    expect((await PDFDocument.load(first.bytes)).getPageCount()).toBeGreaterThan(0);
    expect(hash((await loadOrderReceipt(orderId))!.bytes)).toBe(hash(first.bytes));

    job.state = "pending";
    job.attempt_id = "00000000-0000-4000-8000-000000000003";
    await processOrderNotices(orderId);
    expect(job.state).toBe("sent");
    expect(hash((await uploaded(1)).bytes)).toBe(hash(first.bytes));
    expect(message(1)).toMatchObject({
      to: "18095550101",
      template: {
        name: "limen_pago_confirmado",
        components: [
          { type: "header", parameters: [{ type: "document", document: { id: "media-qa", filename: first.name } }] },
          { type: "body" },
        ],
      },
    });
  });

  it("conserva la incertidumbre y solo marca entrega tras el webhook firmado del remitente", async () => {
    send.mockRejectedValueOnce(new Error("Respuesta perdida"));
    await processOrderNotices(orderId);
    expect(job.state).toBe("uncertain");
    await processOrderNotices(orderId);
    expect(send).toHaveBeenCalledTimes(1);

    const webhook = (secret: string, sender: string, status: string) => {
      const raw = JSON.stringify({
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: sender },
                  statuses: [{ id: "wamid.qa", biz_opaque_callback_data: attempt, status }],
                },
              },
            ],
          },
        ],
      });
      const signature = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
      return receiveWebhook(
        new Request("http://localhost/api/whatsapp", {
          method: "POST",
          headers: { "x-hub-signature-256": signature },
          body: raw,
        }),
      );
    };
    expect((await webhook("incorrecta", "123456", "delivered")).status).toBe(403);
    expect((await webhook("firma-de-prueba", "999999", "delivered")).status).toBe(200);
    expect(job.state).toBe("uncertain");
    expect((await webhook("firma-de-prueba", "123456", "sent")).status).toBe(200);
    expect(job.state).toBe("sent");
    expect((await webhook("firma-de-prueba", "123456", "delivered")).status).toBe(200);
    expect(job.state).toBe("delivered");
  });
});
