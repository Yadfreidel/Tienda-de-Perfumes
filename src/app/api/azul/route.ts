import { z } from "zod";
import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { processOrderNotices } from "@/features/whatsapp/order-notices";
import { getHours } from "@/features/tienda/data";
import { getStoreStatus } from "@/features/horario/store-status";
import { azulConfig, azulEnabled, azulForm } from "@/features/pedidos/azul";
import { ORDER_ERRORS, orderRequestSchema } from "@/features/pedidos/schema";
import { clientIpHash } from "@/lib/ip-hash";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { TAGS } from "@/features/tienda/cache-tags";
import { getServerSupabase } from "@/lib/supabase/server";

const checkoutSchema = z.object({
  id: z.uuid(),
  amount: z.number().int().min(0).max(999_999_999_999),
  order: orderRequestSchema,
});

export async function POST(request: Request) {
  const config = azulConfig();
  if (!config || !azulEnabled()) return Response.json({ error: "payment_unavailable" }, { status: 503 });
  const input = checkoutSchema.safeParse(await request.json().catch(() => null));
  if (!input.success || input.data.order.kind === "wholesale") {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }
  const { id, amount, order } = input.data;
  const [hours, supabase] = await Promise.all([getHours(), getServerSupabase()]);
  const { data: session } = await supabase.auth.getClaims().catch(() => ({ data: null }));
  const closed = !getStoreStatus({ ...hours, now: new Date() }).abierto;

  const { data, error } = await getAdminSupabase().rpc("start_azul_with_whatsapp", {
    p_payload: { ...order, ip_hash: clientIpHash(request), user_id: session?.claims.sub ?? null, card_closed: closed },
    p_id: id,
    p_amount: amount,
    p_merchant_id: config.merchantId,
    p_currency_code: config.currencyCode,
  });
  if (error) {
    const known =
      Object.hasOwn(ORDER_ERRORS, error.message) || ["payment_unavailable", "payment_pending"].includes(error.message);
    return Response.json(
      { error: known ? error.message : "server_error" },
      { status: error.message === "rate_limited" ? 429 : known ? 422 : 500 },
    );
  }
  const result = data as {
    changed?: number;
    existing?: boolean;
    reference?: string;
    amount: number;
    tax: number;
    order_id?: string;
  };
  if (result.changed !== undefined) return Response.json({ changed: result.changed }, { status: 409 });
  if (result.existing) return Response.json({ existing: true });
  if (!result.reference) return Response.json({ error: "server_error" }, { status: 500 });
  revalidateTag(TAGS.catalog, { expire: 0 });
  if (order.whatsapp_opt_in && result.order_id) {
    const orderId = result.order_id;
    after(() => processOrderNotices(orderId));
  }
  return Response.json(azulForm(config, id, result.reference, result.amount, result.tax), {
    headers: { "Cache-Control": "no-store" },
  });
}
