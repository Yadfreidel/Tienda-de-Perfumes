import { timingSafeEqual } from "node:crypto";
import { processOrderNotices } from "@/features/whatsapp/order-notices";

export const maxDuration = 60;

export async function GET(request: Request) {
  const token = process.env.CRON_SECRET;
  const value = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = token ? Buffer.from("Bearer " + token) : null;
  if (!expected || value.length !== expected.length || !timingSafeEqual(value, expected)) {
    return new Response(null, { status: 403 });
  }
  await processOrderNotices();
  return new Response(null, { status: 204 });
}
