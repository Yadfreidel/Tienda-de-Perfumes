"use client";

/** Consultas del POS desde el navegador. RLS y las funciones deciden qué ve cada quien. */
import { getBrowserSupabase } from "@/lib/supabase/client";
import type { PaymentMethod, Tier } from "./ticket-math";

export const POS_PAGE = 25;

export type PosProduct = {
  variant_id: string;
  product_id: string;
  product_name: string;
  brand_name: string | null;
  image_url: string | null;
  sku: string;
  barcode: string | null;
  kind: "bottle" | "decant";
  size_ml: number;
  retail_price: number;
  available: number;
  exact: boolean;
  tiers: Tier[];
};

export async function posSearch(query: string, limit = 24): Promise<PosProduct[]> {
  const { data, error } = await getBrowserSupabase().rpc("pos_search", { p_query: query, p_limit: limit });
  if (error) throw error;
  return (data ?? []) as unknown as PosProduct[];
}

export type CustomerHit = {
  id: string;
  full_name: string;
  phone: string;
  rnc: string | null;
  customer_type: string;
};

export async function searchCustomers(query: string): Promise<CustomerHit[]> {
  const s = query.trim().replace(/[,()%*\\]/g, " ");
  if (s.length < 2) return [];
  const digits = s.replace(/\D/g, "");
  const ors = [`full_name.ilike.*${s}*`];
  if (digits.length >= 3) ors.push(`phone.ilike.*${digits}*`);
  if (digits.length >= 3) ors.push(`rnc.ilike.*${digits}*`);
  const { data, error } = await getBrowserSupabase()
    .from("customers")
    .select("id, full_name, phone, rnc, customer_type")
    .eq("active", true)
    .or(ors.join(","))
    .order("full_name")
    .limit(10);
  if (error) throw error;
  return data;
}

export type SessionReport = {
  id: string;
  code: string;
  status: "open" | "closed";
  opened_by: string;
  opened_by_name: string | null;
  opened_at: string;
  closed_at: string | null;
  opening_amount: number;
  cash: number;
  transfer: number;
  card: number;
  refunds_cash: number;
  refunds_other: number;
  sales_count: number;
  voided_count: number;
  sales_total: number;
  credit_total: number;
  discounts: number;
  expected_cash: number;
  counted_cash: number | null;
  difference: number | null;
  notes: string | null;
};

/** Resumen de una caja; sin id, la caja abierta del usuario (o null). */
export async function fetchSessionReport(sessionId?: string): Promise<SessionReport | null> {
  const { data, error } = await getBrowserSupabase().rpc(
    "cash_session_report",
    sessionId ? { p_session: sessionId } : {},
  );
  if (error) throw error;
  return (data as unknown as SessionReport | null) ?? null;
}

export async function fetchSessions(page: number) {
  const from = (page - 1) * POS_PAGE;
  const { data, error, count } = await getBrowserSupabase()
    .from("cash_sessions")
    .select(
      "id, code, status, opened_at, closed_at, opening_amount, expected_cash, counted_cash, difference, opened_by, profiles!cash_sessions_opened_by_fkey(full_name, email)",
      { count: "exact" },
    )
    .order("opened_at", { ascending: false })
    .range(from, from + POS_PAGE - 1);
  if (error) throw error;
  return { rows: data, total: count ?? 0 };
}

export type InvoiceFilter = "all" | "balance" | "voided" | "session";

export async function fetchInvoices(params: {
  page: number;
  search: string;
  filter: InvoiceFilter;
  sessionId?: string;
}) {
  let q = getBrowserSupabase()
    .from("invoices")
    .select("id, code, status, customer_name, customer_phone, total, balance, refunded_total, created_at, price_list", {
      count: "exact",
    })
    .order("created_at", { ascending: false });
  if (params.filter === "balance") q = q.eq("status", "issued").gt("balance", 0);
  if (params.filter === "voided") q = q.eq("status", "voided");
  if (params.filter === "session" && params.sessionId) q = q.eq("cash_session_id", params.sessionId);
  const s = params.search.trim().replace(/[,()%*\\]/g, " ");
  if (s) {
    const digits = s.replace(/\D/g, "");
    const ors = [`code.ilike.*${s}*`, `customer_name.ilike.*${s}*`];
    if (digits.length >= 3) ors.push(`customer_phone.ilike.*${digits}*`);
    q = q.or(ors.join(","));
  }
  const from = (params.page - 1) * POS_PAGE;
  const { data, error, count } = await q.range(from, from + POS_PAGE - 1);
  if (error) throw error;
  return { rows: data, total: count ?? 0 };
}

export async function fetchInvoice(id: string, withCosts: boolean) {
  const supabase = getBrowserSupabase();
  const [inv, items, payments, notes, margins, itemMargins] = await Promise.all([
    supabase
      .from("invoices")
      .select("*, cashier:profiles!invoices_cashier_id_fkey(full_name, email), orders!invoices_order_id_fkey(number)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("invoice_items").select("*").eq("invoice_id", id).order("line_no"),
    supabase.from("payments").select("*").eq("invoice_id", id).order("created_at"),
    supabase.from("credit_notes").select("*, credit_note_items(*)").eq("invoice_id", id).order("created_at"),
    withCosts
      ? supabase.from("invoice_margins").select("*").eq("invoice_id", id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    withCosts
      ? supabase.from("invoice_item_margins").select("*").eq("invoice_id", id)
      : Promise.resolve({ data: [], error: null }),
  ]);
  for (const r of [inv, items, payments, notes, margins, itemMargins]) if (r.error) throw r.error;
  if (!inv.data) return null;
  return {
    invoice: inv.data,
    items: items.data ?? [],
    payments: (payments.data ?? []) as ((typeof payments.data & object)[number] & { method: PaymentMethod })[],
    notes: notes.data ?? [],
    margin: margins.data,
    itemMargins: new Map((itemMargins.data ?? []).map((m) => [m.invoice_item_id as string, m])),
  };
}

export type InvoiceDetail = NonNullable<Awaited<ReturnType<typeof fetchInvoice>>>;

/** Pedido web con sus líneas, para cargarlo en el ticket. */
export async function fetchOrderForPos(id: string) {
  const supabase = getBrowserSupabase();
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, number, status, invoice_id, customer_id, customer_name, customer_phone, shipping_cost, order_items(variant_id, quantity)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export type CustomerCredit = {
  /** null = sin tope; 0 = sin crédito. */
  limit: number | null;
  balance: number;
  overdue: number;
  /** null = sin tope. */
  available: number | null;
};

/** Crédito del cliente elegido en el ticket (la base vuelve a validar al facturar). */
export async function fetchCustomerCredit(customerId: string): Promise<CustomerCredit> {
  const supabase = getBrowserSupabase();
  const [c, r] = await Promise.all([
    supabase.from("customers").select("credit_limit").eq("id", customerId).maybeSingle(),
    supabase.from("customer_receivables").select("balance, overdue").eq("customer_id", customerId).maybeSingle(),
  ]);
  if (c.error) throw c.error;
  const limit =
    c.data?.credit_limit === null || c.data?.credit_limit === undefined ? null : Number(c.data.credit_limit);
  const balance = Number(r.data?.balance ?? 0);
  return {
    limit,
    balance,
    overdue: Number(r.data?.overdue ?? 0),
    available: limit === null ? null : Math.max(limit - balance, 0),
  };
}
