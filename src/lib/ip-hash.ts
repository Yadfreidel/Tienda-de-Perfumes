import "server-only";

import { createHash } from "node:crypto";

/** IP del cliente convertida en hash con sal (para límites de intentos sin guardar la IP). */
export function clientIpHash(request: Request): string | null {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip") ?? null;
  if (!ip) return null;
  const salt = process.env.ORDER_IP_SALT ?? "limen7";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}
