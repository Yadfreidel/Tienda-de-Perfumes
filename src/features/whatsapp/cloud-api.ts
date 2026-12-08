import "server-only";

export function whatsappConfig() {
  const sender = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const version = process.env.WHATSAPP_GRAPH_VERSION;
  if (!process.env.WHATSAPP_APP_SECRET || !process.env.WHATSAPP_VERIFY_TOKEN) return null;
  if (!sender || !/^\d+$/.test(sender) || !token || !version || !/^v\d+\.\d+$/.test(version)) return null;
  return {
    sender,
    token,
    endpoint: "https://graph.facebook.com/" + version + "/" + sender,
    language: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "es",
    received: process.env.WHATSAPP_RECEIVED_TEMPLATE || "limen_pedido_recibido",
    paid: process.env.WHATSAPP_PAID_TEMPLATE || "limen_pago_confirmado",
  };
}

type Config = NonNullable<ReturnType<typeof whatsappConfig>>;

export async function uploadDocument(config: Config, pdf: Uint8Array<ArrayBuffer>, filename: string) {
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", "application/pdf");
  form.append("file", new Blob([pdf], { type: "application/pdf" }), filename);
  const res = await fetch(config.endpoint + "/media", {
    method: "POST",
    headers: { Authorization: "Bearer " + config.token },
    signal: AbortSignal.timeout(8000),
    body: form,
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || typeof payload?.id !== "string") throw new Error("No se pudo subir el comprobante a WhatsApp.");
  return payload.id as string;
}

export async function sendOrderTemplate(
  config: Config,
  phone: string,
  attempt: string,
  kind: "received" | "paid",
  fields: string[],
  document?: { id: string; filename: string },
): Promise<{ state: "sent"; id: string } | { state: "failed" | "uncertain" }> {
  try {
    const res = await fetch(config.endpoint + "/messages", {
      method: "POST",
      headers: { Authorization: "Bearer " + config.token, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone,
        recipient_type: "individual",
        type: "template",
        biz_opaque_callback_data: attempt,
        template: {
          name: config[kind],
          language: { code: config.language },
          components: [
            ...(document ? [{ type: "header", parameters: [{ type: "document", document }] }] : []),
            { type: "body", parameters: fields.map((text) => ({ type: "text", text })) },
          ],
        },
      }),
    });
    const payload = await res.json().catch(() => null);
    const id = payload?.messages?.[0]?.id;
    if (res.ok && typeof id === "string" && id) return { state: "sent", id };
    if (res.status >= 400 && res.status < 500 && res.status !== 408 && typeof payload?.error?.code === "number") {
      return { state: "failed" };
    }
    return { state: "uncertain" };
  } catch {
    return { state: "uncertain" };
  }
}
