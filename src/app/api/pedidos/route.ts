/**
 * POST /api/pedidos: crea un pedido web.
 * 1) valida con Zod, 2) comprueba el horario (misma función que la interfaz),
 * 3) llama a create_order con la llave de servidor; la base recalcula precios
 *    y aplica el límite de intentos.
 */
import { after } from "next/server";
import { getStoreStatus } from "@/features/horario/store-status";
import { processOrderNotices } from "@/features/whatsapp/order-notices";
import { orderRequestSchema, type CreatedOrder } from "@/features/pedidos/schema";
import { getHours, getStoreSettings } from "@/features/tienda/data";
import { isSupabaseConfigured } from "@/lib/env";
import { clientIpHash } from "@/lib/ip-hash";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

const KNOWN_ERRORS = new Set([
  "invalid_name",
  "invalid_phone",
  "invalid_notes",
  "invalid_address",
  "invalid_zone",
  "invalid_delivery_method",
  "pickup_disabled",
  "delivery_disabled",
  "invalid_items",
  "unavailable_items",
  "out_of_stock",
  "scheduled_not_allowed",
  "rate_limited",
  "wholesale_min_qty",
  "wholesale_not_allowed",
]);

function error(code: string, status: number, issues?: unknown) {
  return Response.json({ error: code, issues }, { status });
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured) return error("server_error", 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return error("invalid_request", 400);
  }

  const parsed = orderRequestSchema.safeParse(body);
  if (!parsed.success) {
    return error(
      "invalid_request",
      400,
      parsed.error.issues.map((i) => ({ path: i.path, message: i.message })),
    );
  }
  const order = parsed.data;
  // Campo trampa lleno = bot. Se responde como error genérico.
  if (order.website) return error("invalid_request", 400);

  const [hours, settings] = await Promise.all([getHours(), getStoreSettings()]);
  const status = getStoreStatus({
    now: new Date(),
    weekly: hours.weekly,
    specialDays: hours.specialDays,
    override: hours.override,
    timeZone: hours.timeZone,
  });
  const scheduled = !status.abierto;
  if (scheduled && !(order.scheduled && settings.allow_scheduled_orders)) {
    return error("closed", 409);
  }

  let userId: string | null = null;
  try {
    const supabase = await getServerSupabase();
    const { data } = await supabase.auth.getClaims();
    userId = (data?.claims?.sub as string | undefined) ?? null;
  } catch {
    userId = null;
  }

  const { data, error: rpcError } = await getAdminSupabase().rpc("create_order_with_whatsapp", {
    p_payload: {
      customer: order.customer,
      delivery: order.delivery,
      notes: order.notes ?? null,
      items: order.items,
      scheduled,
      kind: order.kind ?? "retail",
      ip_hash: clientIpHash(request),
      user_id: userId,
      whatsapp_opt_in: order.whatsapp_opt_in === true,
    },
  });

  if (rpcError) {
    if (KNOWN_ERRORS.has(rpcError.message)) {
      return error(
        rpcError.message,
        rpcError.message === "rate_limited" ? 429 : rpcError.message === "wholesale_not_allowed" ? 403 : 422,
        rpcError.message === "out_of_stock" || rpcError.message === "wholesale_min_qty" ? rpcError.details : undefined,
      );
    }
    console.error("[pedidos] create_order falló:", rpcError);
    return error("server_error", 500);
  }

  const saved = data as CreatedOrder;
  if (order.whatsapp_opt_in) after(() => processOrderNotices(saved.id));
  return Response.json({ order: saved }, { status: 201 });
}
