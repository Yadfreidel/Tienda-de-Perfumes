import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getAdminSupabase } from "@/lib/supabase/admin";

const equal = (left: string, right: string) => {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
};

const eventSchema = z.object({
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          value: z.object({
            metadata: z.object({ phone_number_id: z.string() }).optional(),
            statuses: z
              .array(
                z.object({
                  id: z.string().min(1).max(512),
                  status: z.string(),
                  biz_opaque_callback_data: z.string().optional(),
                }),
              )
              .optional(),
          }),
        }),
      ),
    }),
  ),
});

export function GET(request: Request) {
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  const args = new URL(request.url).searchParams;
  if (token && args.get("hub.mode") === "subscribe" && equal(args.get("hub.verify_token") ?? "", token)) {
    return new Response(args.get("hub.challenge") ?? "");
  }
  return new Response(null, { status: 403 });
}

export async function POST(request: Request) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  const sender = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!secret || !sender) return new Response(null, { status: 503 });
  const signature = request.headers.get("x-hub-signature-256");
  if (!signature) return new Response(null, { status: 403 });
  const raw = Buffer.from(await request.arrayBuffer());
  const expected = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
  if (!equal(signature, expected)) return new Response(null, { status: 403 });
  const input = eventSchema.safeParse(await new Response(raw).json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400 });
  const admin = getAdminSupabase();
  for (const { changes } of input.data.entry) {
    for (const { value } of changes) {
      if (value.metadata?.phone_number_id !== sender) continue;
      for (const status of value.statuses ?? []) {
        const state = status.status === "read" ? "delivered" : status.status;
        if (!["sent", "delivered", "failed"].includes(state)) continue;
        const attempt = z.uuid().safeParse(status.biz_opaque_callback_data);
        const { error } = await admin.rpc("record_order_whatsapp_status", {
          p_attempt: attempt.success ? attempt.data : null,
          p_sender: sender,
          p_provider: status.id,
          p_state: state,
        });
        if (error) return new Response(null, { status: 503 });
      }
    }
  }
  return new Response(null, { status: 200 });
}
