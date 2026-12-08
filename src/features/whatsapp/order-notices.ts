import "server-only";

import { PDFDocument, StandardFonts } from "pdf-lib";
import { ORDER_PAYMENT_LABELS, type OrderPayment } from "@/features/pedidos/order-payment";
import { loadTicket } from "@/features/pos/ticket-data";
import { renderTicketPdf } from "@/features/pos/ticket-pdf";
import { PAYMENT_METHODS } from "@/features/pos/ticket-math";
import { getStoreSettings } from "@/features/tienda/data";
import { formatDateTime } from "@/lib/format/datetime";
import { toWhatsAppNumber } from "@/lib/format/phone";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Tables } from "@/lib/supabase/database.types";
import { sendOrderTemplate, uploadDocument, whatsappConfig } from "./cloud-api";

type Payload = {
  number: string;
  customer: string;
  phone: string;
  delivery: "pickup" | "delivery";
  fulfillment: string;
  total: number;
  payment: OrderPayment;
  confirmation: null | {
    invoice_id: string | null;
    method: keyof typeof PAYMENT_METHODS;
    reference: string | null;
    amount: number;
    verified_at: string;
  };
  items: { name: string; size: string; quantity: number }[];
};

type Job = Tables<"order_whatsapp_outbox">;
type Admin = ReturnType<typeof getAdminSupabase>;

const money = (value: number, symbol: string) =>
  symbol + " " + Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clean = (value: string) => value.replace(/\s+/g, " ").trim();
const itemsText = (order: Payload) =>
  order.items.map((item) => clean(item.name + " · " + item.size + " × " + item.quantity));

function nextStep(order: Payload) {
  if (order.fulfillment === "delivered") return "Gracias por tu compra.";
  if (order.fulfillment === "cancelled") return "Contáctanos si necesitas ayuda con este pedido.";
  if (order.delivery === "pickup")
    return order.fulfillment === "ready"
      ? "Tu pedido está listo para retirar."
      : "Te avisaremos cuando esté listo para retirar.";
  return "Te avisaremos con los detalles del envío.";
}

async function loadPayload(admin: Admin, orderId: string) {
  const { data, error } = await admin.rpc("order_whatsapp_payload", { p_order: orderId });
  if (error || !data) throw new Error("No se pudo leer el pedido.");
  return data as unknown as Payload;
}

async function receiptPdf(order: Payload, settings: Awaited<ReturnType<typeof getStoreSettings>>) {
  const payment = order.confirmation;
  if (!payment) throw new Error("El pedido no tiene un pago verificado.");
  const doc = await PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage();
  let y = 780;
  function line(text: string, title = false) {
    const face = title ? bold : font;
    const size = title ? 16 : 11;
    const safe = clean(text).replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
    let part = "";
    for (const character of safe) {
      if (face.widthOfTextAtSize(part + character, size) > 490) {
        draw(part);
        part = "";
      }
      part += character;
    }
    draw(part);
    function draw(content: string) {
      if (y < 55) {
        page = doc.addPage();
        y = 780;
      }
      page.drawText(content, { x: 50, y, font: face, size });
      y -= title ? 32 : 20;
    }
  }
  line(settings.business_name, true);
  line("Recibo de pago " + order.number, true);
  line("Comprobante interno de pago, sin valor fiscal.");
  line("Comprador: " + order.customer);
  line("Fecha de verificación: " + formatDateTime(payment.verified_at, settings.timezone));
  line("Pago confirmado: " + money(payment.amount, settings.currency_symbol));
  line("Método: " + PAYMENT_METHODS[payment.method]);
  if (payment.reference) line("Referencia: " + payment.reference);
  for (const item of itemsText(order)) line(item);
  return doc.save();
}

export async function loadOrderReceipt(orderId: string) {
  const admin = getAdminSupabase();
  const [order, settings] = await Promise.all([loadPayload(admin, orderId), getStoreSettings()]);
  if (!order.confirmation || order.confirmation.invoice_id) return null;
  const saved = await admin
    .from("order_whatsapp_outbox")
    .select("document_pdf")
    .eq("order_id", orderId)
    .eq("kind", "paid")
    .maybeSingle();
  if (saved.error) throw saved.error;
  const bytes = saved.data?.document_pdf
    ? Buffer.from(saved.data.document_pdf, "base64")
    : await receiptPdf(order, settings);
  return { bytes, filename: "Recibo-" + order.number + ".pdf" };
}

async function documentForJob(
  admin: Admin,
  job: Job,
  order: Payload,
  settings: Awaited<ReturnType<typeof getStoreSettings>>,
) {
  if (job.document_pdf && job.document_name) {
    return { bytes: Uint8Array.from(Buffer.from(job.document_pdf, "base64")), filename: job.document_name };
  }
  const invoiceId = order.confirmation?.invoice_id;
  if (invoiceId) {
    const ticket = await loadTicket(invoiceId, admin);
    if (!ticket || ticket.invoice.order_id !== job.order_id || ticket.invoice.status !== "issued") {
      throw new Error("La factura vinculada no está disponible.");
    }
    const bytes = await renderTicketPdf(ticket, ticket.settings.ticket_width);
    return { bytes: Uint8Array.from(bytes), filename: "Factura-" + order.number + ".pdf" };
  }
  return { bytes: Uint8Array.from(await receiptPdf(order, settings)), filename: "Recibo-" + order.number + ".pdf" };
}

async function processJob(admin: Admin, job: Job, config: NonNullable<ReturnType<typeof whatsappConfig>>) {
  if (!job.attempt_id) throw new Error("El aviso no tiene identificador de intento.");
  const attempt = job.attempt_id;
  const update = (values: Partial<Job>, state: string) =>
    admin
      .from("order_whatsapp_outbox")
      .update({ ...values, updated_at: new Date().toISOString() })
      .eq("id", job.id)
      .eq("attempt_id", attempt)
      .eq("state", state)
      .select("id")
      .maybeSingle();
  let fields: string[];
  let recipient: string;
  let attachment: { id: string; filename: string } | undefined;
  const kind = job.kind === "paid" ? "paid" : "received";
  try {
    const [order, settings] = await Promise.all([loadPayload(admin, job.order_id), getStoreSettings()]);
    recipient = toWhatsAppNumber(order.phone);
    if (!/^[1-9]\d{9,14}$/.test(recipient))
      throw new Error("El número del comprador no tiene un código de país válido.");
    const common = [clean(settings.business_name), clean(order.customer), order.number, itemsText(order).join("; ")];
    if (kind === "paid") {
      if (order.payment.status !== "paid" || !order.confirmation) throw new Error("El pago ya no figura como pagado.");
      const { bytes, filename } = await documentForJob(admin, job, order, settings);
      const stored = await update(
        { document_pdf: Buffer.from(bytes).toString("base64"), document_name: filename },
        "preparing",
      );
      if (stored.error) throw stored.error;
      if (!stored.data) return;
      attachment = { id: await uploadDocument(config, bytes, filename), filename };
      fields = [...common, money(order.confirmation.amount, settings.currency_symbol), nextStep(order)];
    } else {
      fields = [
        ...common,
        order.delivery === "pickup" ? "Retiro en tienda" : "Envío a domicilio",
        money(order.total, settings.currency_symbol),
        ORDER_PAYMENT_LABELS[order.payment.status],
        order.payment.status === "pending"
          ? "Te avisaremos por este medio cuando confirmemos el pago."
          : nextStep(order),
      ];
    }
  } catch (error) {
    const result = await update(
      { state: "failed", error: error instanceof Error ? error.message : "No se pudo preparar el aviso." },
      "preparing",
    );
    if (result.error) throw result.error;
    return;
  }

  // El intento queda registrado antes del POST. Si se pierde la respuesta,
  // solo el webhook puede resolverlo. El procesador nunca lo vuelve a reclamar.
  const dispatch = await update({ state: "sending", sender_id: config.sender }, "preparing");
  if (dispatch.error) throw dispatch.error;
  if (!dispatch.data) return;
  const outcome = await sendOrderTemplate(config, recipient, attempt, kind, fields, attachment);
  const result =
    outcome.state === "sent"
      ? await admin.rpc("record_order_whatsapp_status", {
          p_attempt: attempt,
          p_sender: config.sender,
          p_provider: outcome.id,
          p_state: "sent",
        })
      : await update(
          {
            state: outcome.state,
            error:
              outcome.state === "failed"
                ? "WhatsApp rechazó el aviso. Revisa el número y la plantilla antes de reintentar."
                : "WhatsApp todavía no confirmó si aceptó el aviso.",
          },
          "sending",
        );
  if (result.error) throw result.error;
}

export async function processOrderNotices(orderId?: string) {
  const config = whatsappConfig();
  if (!config) return;
  try {
    const admin = getAdminSupabase();
    for (let i = 0; i < (orderId ? 2 : 3); i++) {
      const { data, error } = await admin.rpc("claim_order_whatsapp", { p_order: orderId });
      if (error) throw error;
      if (!data?.length) break;
      await processJob(admin, data[0], config);
    }
  } catch {
    console.error("[whatsapp] No se pudo procesar la cola de avisos.");
  }
}
