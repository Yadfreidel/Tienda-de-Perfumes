"use server";

import { after } from "next/server";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { processOrderNotices } from "@/features/whatsapp/order-notices";
import { noticeKind, paymentInput, type OrderPayment } from "./order-payment";

export async function confirmOrderPayment(input: unknown) {
  const parsed = paymentInput.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Revisa los datos." };
  const p = parsed.data;
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("confirm_order_payment", {
    p_order: p.orderId,
    p_method: p.method,
    p_amount: p.amount,
    p_reference: p.reference,
  });
  if (error || !data) {
    return {
      ok: false as const,
      error:
        error?.code === "22023" || error?.code === "42501"
          ? error.message
          : "No se pudo confirmar. Puedes reintentar sin duplicar el pago.",
    };
  }
  after(() => processOrderNotices(p.orderId));
  return { ok: true as const, payment: data as unknown as OrderPayment };
}

export async function retryOrderNotice(orderId: string, kind: unknown) {
  const type = noticeKind.safeParse(kind);
  if (!z.uuid().safeParse(orderId).success || !type.success) return false;
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("retry_order_whatsapp", { p_order: orderId, p_kind: type.data });
  if (error || !data) return false;
  after(() => processOrderNotices(orderId));
  return true;
}
