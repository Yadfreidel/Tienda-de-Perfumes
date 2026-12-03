"use server";

/**
 * Acciones del POS. Llaman a las funciones de la base con la sesión del usuario:
 * la base revisa permisos, recalcula precios y guarda todo en una transacción.
 * Lo que mueve stock invalida el catálogo público ("Agotado" al instante).
 */
import { updateTag } from "next/cache";
import type { PostgrestError } from "@supabase/supabase-js";
import { TAGS } from "@/features/tienda/cache-tags";
import type { Json } from "@/lib/supabase/database.types";
import { getServerSupabase } from "@/lib/supabase/server";
import { abonoSchema, closeSessionSchema, invoiceSchema, openSessionSchema, returnSchema, voidSchema } from "./schemas";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

function dbError(error: PostgrestError | null, fallback = "No se pudo completar"): string {
  if (!error) return fallback;
  if (error.message === "insufficient_stock") {
    return `No hay suficiente existencia${error.details ? ` de ${error.details}` : ""}`;
  }
  if (error.code === "42501" || /permission denied|row-level security/i.test(error.message)) {
    return error.message.startsWith("No tienes") ? error.message : "No tienes permiso para esta acción";
  }
  if (error.code === "23505" && /cash_sessions_one_open/.test(error.message)) return "Ya tienes una caja abierta";
  if (error.code === "22023" || error.code === "P0001") return error.message;
  return `${fallback}: ${error.message}`;
}

const first = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? "Datos inválidos";

export async function openCashSession(input: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = openSessionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("open_cash_session", {
    p_opening_amount: parsed.data.opening_amount,
    p_notes: parsed.data.notes ?? undefined,
  });
  if (error || !data) return { ok: false, error: dbError(error, "No se pudo abrir la caja") };
  return { ok: true, data: { id: data } };
}

export async function closeCashSession(input: unknown): Promise<ActionResult<Json>> {
  const parsed = closeSessionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("close_cash_session", {
    p_counted_cash: parsed.data.counted_cash,
    p_notes: parsed.data.notes ?? undefined,
  });
  if (error) return { ok: false, error: dbError(error, "No se pudo cerrar la caja") };
  return { ok: true, data };
}

export type InvoiceCreated = {
  id: string;
  code: string;
  total: number;
  tax: number;
  paid: number;
  change: number;
  balance: number;
};

export async function createInvoice(input: unknown): Promise<ActionResult<InvoiceCreated>> {
  const parsed = invoiceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const p = parsed.data;
  const customer =
    p.customer && (p.customer.name || p.customer.phone)
      ? { name: p.customer.name, phone: p.customer.phone, rnc: p.customer.rnc }
      : null;
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("create_invoice", {
    p_payload: { ...p, customer } as unknown as Json,
  });
  if (error || !data) return { ok: false, error: dbError(error, "No se pudo facturar") };
  updateTag(TAGS.catalog);
  const r = data as Record<string, string | number>;
  return {
    ok: true,
    data: {
      id: String(r.id),
      code: String(r.code),
      total: Number(r.total),
      tax: Number(r.tax),
      paid: Number(r.paid),
      change: Number(r.change),
      balance: Number(r.balance),
    },
  };
}

export async function addInvoicePayment(input: unknown): Promise<ActionResult<{ balance: number }>> {
  const parsed = abonoSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("add_invoice_payment", {
    p_invoice: parsed.data.invoice_id,
    p_method: parsed.data.method,
    p_amount: parsed.data.amount,
    p_reference: parsed.data.reference || undefined,
  });
  if (error) return { ok: false, error: dbError(error, "No se pudo registrar el abono") };
  return { ok: true, data: { balance: Number((data as { balance: number }).balance) } };
}

export async function voidInvoice(input: unknown): Promise<ActionResult<{ refunded: number }>> {
  const parsed = voidSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("void_invoice", {
    p_invoice: parsed.data.invoice_id,
    p_reason: parsed.data.reason,
  });
  if (error) return { ok: false, error: dbError(error, "No se pudo anular") };
  updateTag(TAGS.catalog);
  return { ok: true, data: { refunded: Number((data as { refunded: number }).refunded) } };
}

export async function returnInvoiceItems(
  input: unknown,
): Promise<ActionResult<{ code: string; total: number; refund: number; applied: number }>> {
  const parsed = returnSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("return_invoice_items", {
    p_payload: { ...parsed.data, items: parsed.data.items.filter((i) => i.quantity > 0) } as unknown as Json,
  });
  if (error) return { ok: false, error: dbError(error, "No se pudo registrar la devolución") };
  updateTag(TAGS.catalog);
  const r = data as Record<string, string | number>;
  return {
    ok: true,
    data: { code: String(r.code), total: Number(r.total), refund: Number(r.refund), applied: Number(r.applied) },
  };
}
