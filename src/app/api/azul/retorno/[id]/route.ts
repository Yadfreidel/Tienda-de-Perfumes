import { revalidateTag } from "next/cache";
import { azulConfig, azulStatus } from "@/features/pedidos/azul";
import { verifyAzulResponse } from "@/features/pedidos/azul-signature";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { TAGS } from "@/features/tienda/cache-tags";
import { z } from "zod";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404 });

  const config = azulConfig();
  const query = new URL(request.url).searchParams;
  if (config && query.has("AuthHash")) {
    try {
      const attempt = await azulStatus(id);
      // Payment Page does not sign a response currency. Each MID is single-currency.
      if (
        attempt?.status === "pending" &&
        attempt.merchantId === config.merchantId &&
        attempt.currencyCode === config.currencyCode &&
        (!query.has("Discounted") || query.get("Discounted") === "0")
      ) {
        const result = verifyAzulResponse(query, config.key, attempt.reference, attempt.amount);
        if (result) {
          const { error } = await getAdminSupabase().rpc("resolve_azul_payment", {
            p_id: id,
            p_reference: attempt.reference,
            p_amount: attempt.amount,
            p_status: result.status,
            p_rrn: result.rrn,
          });
          if (error) throw new Error("No se pudo registrar el resultado");
          revalidateTag(TAGS.catalog, { expire: 0 });
        }
      }
    } catch {
      // The callback can be retried. Keep the reservation whenever the outcome is uncertain.
      return new Response("Estamos verificando tu pago. Recarga esta página.", {
        status: 503,
        headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
      });
    }
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: `/carrito/pago/${id}`,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
