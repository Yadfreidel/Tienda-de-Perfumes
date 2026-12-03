"use server";

/**
 * Acciones de mayoreo y clientes. Todo pasa por funciones de la base, que
 * revisan permisos (gestionar_clientes) y validan los datos otra vez.
 */
import { revalidatePath } from "next/cache";
import type { PostgrestError } from "@supabase/supabase-js";
import type { Json } from "@/lib/supabase/database.types";
import { getServerSupabase } from "@/lib/supabase/server";
import { applicationSchema, customerPaymentSchema, customerTermsSchema, reviewSchema } from "./schemas";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

function dbError(error: PostgrestError | null, fallback = "No se pudo completar"): string {
  if (!error) return fallback;
  if (error.message === "rate_limited") return "Demasiados intentos. Prueba de nuevo mañana.";
  if (error.code === "42501" || /permission denied|row-level security/i.test(error.message)) {
    return /^(No tienes|Solo un|Inicia sesión)/.test(error.message)
      ? error.message
      : "No tienes permiso para esta acción";
  }
  if (error.code === "22023" || error.code === "P0001") return error.message;
  return `${fallback}: ${error.message}`;
}

const first = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? "Datos inválidos";

export async function applyWholesale(input: unknown): Promise<ActionResult> {
  const parsed = applicationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  // Bot: respuesta de éxito sin guardar nada.
  if (parsed.data.website) return { ok: true, data: undefined };
  const payload: Record<string, unknown> = { ...parsed.data };
  delete payload.website;
  const supabase = await getServerSupabase();
  const { error } = await supabase.rpc("apply_wholesale", { p_payload: payload as Json });
  if (error) return { ok: false, error: dbError(error, "No se pudo enviar la solicitud") };
  revalidatePath("/mayoreo/solicitud");
  return { ok: true, data: undefined };
}

export type ReviewResult = {
  status: "approved" | "rejected";
  customer_id: string | null;
  phone: string;
  contact_name: string;
  business_name: string;
};

export async function reviewApplication(input: unknown): Promise<ActionResult<ReviewResult>> {
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const d = parsed.data;
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("review_wholesale_application", {
    p_id: d.id,
    p_approve: d.approve,
    p_note: d.note,
    p_credit_limit: d.credit_limit ?? undefined,
    p_credit_days: d.credit_days ?? 30,
  });
  if (error || !data) return { ok: false, error: dbError(error, "No se pudo guardar la revisión") };
  revalidatePath("/clientes", "layout");
  return { ok: true, data: data as unknown as ReviewResult };
}

export async function setCustomerWholesale(customerId: string, wholesale: boolean): Promise<ActionResult> {
  const supabase = await getServerSupabase();
  const { error } = await supabase.rpc("set_customer_wholesale", { p_customer: customerId, p_wholesale: wholesale });
  if (error) return { ok: false, error: dbError(error, "No se pudo cambiar el tipo de cliente") };
  revalidatePath("/clientes", "layout");
  return { ok: true, data: undefined };
}

export async function updateCustomer(input: unknown): Promise<ActionResult> {
  const parsed = customerTermsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const { id, ...d } = parsed.data;
  const supabase = await getServerSupabase();
  const { error } = await supabase
    .from("customers")
    .update({
      full_name: d.full_name,
      business_name: d.business_name ?? null,
      ...(d.phone ? { phone: d.phone } : {}),
      email: d.email || null,
      rnc: d.rnc ?? null,
      address: d.address ?? null,
      notes: d.notes ?? null,
      credit_limit: d.credit_limit,
      credit_days: d.credit_days,
    })
    .eq("id", id);
  if (error) return { ok: false, error: dbError(error, "No se pudo guardar el cliente") };
  revalidatePath("/clientes", "layout");
  return { ok: true, data: undefined };
}

export type PaymentApplied = { applied: { invoice_id: string; code: string; amount: number }[]; balance: number };

export async function addCustomerPayment(input: unknown): Promise<ActionResult<PaymentApplied>> {
  const parsed = customerPaymentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const d = parsed.data;
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("add_customer_payment", {
    p_customer: d.customer_id,
    p_method: d.method,
    p_amount: d.amount,
    p_reference: d.reference,
  });
  if (error || !data) return { ok: false, error: dbError(error, "No se pudo registrar el abono") };
  revalidatePath("/clientes", "layout");
  return { ok: true, data: data as unknown as PaymentApplied };
}
