/**
 * POST /api/lista-espera: "Avísame cuando llegue".
 * Valida con Zod y llama a join_waitlist con la llave de servidor; la base
 * aplica el límite de intentos y evita duplicados.
 */
import { waitlistRequestSchema } from "@/features/inventario/schemas";
import { isSupabaseConfigured } from "@/lib/env";
import { clientIpHash } from "@/lib/ip-hash";
import { getAdminSupabase } from "@/lib/supabase/admin";

const KNOWN = new Set(["invalid_name", "invalid_phone", "unavailable_items", "rate_limited"]);

export async function POST(request: Request) {
  if (!isSupabaseConfigured) return Response.json({ error: "server_error" }, { status: 503 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }
  const parsed = waitlistRequestSchema.safeParse(body);
  if (!parsed.success || parsed.data.website) {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }
  const { error } = await getAdminSupabase().rpc("join_waitlist", {
    p_payload: {
      variant_id: parsed.data.variant_id,
      name: parsed.data.name,
      phone: parsed.data.phone,
      ip_hash: clientIpHash(request),
    },
  });
  if (error) {
    if (KNOWN.has(error.message)) {
      return Response.json({ error: error.message }, { status: error.message === "rate_limited" ? 429 : 422 });
    }
    console.error("[lista-espera] join_waitlist falló:", error);
    return Response.json({ error: "server_error" }, { status: 500 });
  }
  return Response.json({ ok: true }, { status: 201 });
}
