/**
 * Lecturas del módulo de clientes (navegador, con la sesión del usuario: RLS
 * decide qué se ve).
 */
import { getBrowserSupabase } from "@/lib/supabase/client";

export const CUSTOMERS_PAGE = 30;
export type CustomerFilter = "all" | "wholesale" | "balance";

export type Receivable = {
  customer_id: string;
  balance: number;
  overdue: number;
  open_invoices: number;
  oldest_due: string | null;
  max_days_overdue: number;
  bucket_current: number;
  bucket_1_30: number;
  bucket_31_60: number;
  bucket_61_90: number;
  bucket_90_plus: number;
};

const clean = (s: string) => s.trim().replace(/[,()%*\\]/g, " ");

function toReceivable(r: Record<string, unknown>): Receivable {
  const n = (k: string) => Number(r[k] ?? 0);
  return {
    customer_id: String(r.customer_id),
    balance: n("balance"),
    overdue: n("overdue"),
    open_invoices: n("open_invoices"),
    oldest_due: (r.oldest_due as string | null) ?? null,
    max_days_overdue: n("max_days_overdue"),
    bucket_current: n("bucket_current"),
    bucket_1_30: n("bucket_1_30"),
    bucket_31_60: n("bucket_31_60"),
    bucket_61_90: n("bucket_61_90"),
    bucket_90_plus: n("bucket_90_plus"),
  };
}

export async function fetchReceivables(): Promise<Receivable[]> {
  const { data, error } = await getBrowserSupabase()
    .from("customer_receivables")
    .select("*")
    .order("balance", { ascending: false })
    .limit(1000);
  if (error) throw error;
  return (data ?? []).map((r) => toReceivable(r as Record<string, unknown>));
}

export async function fetchCustomers(params: { page: number; search: string; filter: CustomerFilter }) {
  const supabase = getBrowserSupabase();
  let ids: string[] | null = null;
  if (params.filter === "balance") {
    const rec = await fetchReceivables();
    ids = rec.filter((r) => r.balance > 0).map((r) => r.customer_id);
    if (ids.length === 0) return { rows: [], total: 0, receivables: new Map<string, Receivable>() };
  }
  let q = supabase
    .from("customers")
    .select("id, full_name, business_name, phone, customer_type, credit_limit, credit_days, active", {
      count: "exact",
    })
    .order("full_name");
  if (params.filter === "wholesale") q = q.eq("customer_type", "wholesale");
  if (ids) q = q.in("id", ids.slice(0, 500));
  const s = clean(params.search);
  if (s) {
    const digits = s.replace(/\D/g, "");
    const ors = [`full_name.ilike.*${s}*`, `business_name.ilike.*${s}*`, `rnc.ilike.*${s}*`];
    if (digits.length >= 3) ors.push(`phone.ilike.*${digits}*`);
    q = q.or(ors.join(","));
  }
  const from = (params.page - 1) * CUSTOMERS_PAGE;
  const { data, error, count } = await q.range(from, from + CUSTOMERS_PAGE - 1);
  if (error) throw error;
  const rows = data ?? [];
  const receivables = new Map<string, Receivable>();
  if (rows.length) {
    const { data: rec, error: rErr } = await supabase
      .from("customer_receivables")
      .select("*")
      .in(
        "customer_id",
        rows.map((r) => r.id),
      );
    if (rErr) throw rErr;
    for (const r of rec ?? []) receivables.set(String(r.customer_id), toReceivable(r as Record<string, unknown>));
  }
  return { rows, total: count ?? 0, receivables };
}

export async function fetchCustomer(id: string) {
  const supabase = getBrowserSupabase();
  const [c, rec, open, recent] = await Promise.all([
    supabase.from("customers").select("*").eq("id", id).maybeSingle(),
    supabase.from("customer_receivables").select("*").eq("customer_id", id).maybeSingle(),
    supabase
      .from("invoices")
      .select("id, code, created_at, due_date, total, balance, status")
      .eq("customer_id", id)
      .eq("status", "issued")
      .gt("balance", 0)
      .order("due_date", { ascending: true, nullsFirst: true }),
    supabase
      .from("invoices")
      .select("id, code, created_at, total, balance, refunded_total, status, price_list")
      .eq("customer_id", id)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);
  if (c.error) throw c.error;
  if (open.error) throw open.error;
  return {
    customer: c.data,
    receivable: rec.data ? toReceivable(rec.data as Record<string, unknown>) : null,
    openInvoices: open.data ?? [],
    recentInvoices: recent.data ?? [],
  };
}
export type CustomerDetail = Awaited<ReturnType<typeof fetchCustomer>>;

export async function fetchApplications(status: "pending" | "reviewed") {
  let q = getBrowserSupabase()
    .from("wholesale_applications")
    .select("*")
    .order("created_at", { ascending: status === "pending" })
    .limit(100);
  q = status === "pending" ? q.eq("status", "pending") : q.neq("status", "pending");
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}
export type Application = Awaited<ReturnType<typeof fetchApplications>>[number];

export async function fetchCustomerNames(ids: string[]) {
  if (!ids.length) return new Map<string, { full_name: string; business_name: string | null; phone: string }>();
  const { data, error } = await getBrowserSupabase()
    .from("customers")
    .select("id, full_name, business_name, phone")
    .in("id", ids.slice(0, 1000));
  if (error) throw error;
  return new Map((data ?? []).map((c) => [c.id, c]));
}

/** Total de una lista de saldos por tramo de antigüedad. */
export function agingTotals(rows: Receivable[]) {
  return rows.reduce(
    (t, r) => ({
      balance: t.balance + r.balance,
      overdue: t.overdue + r.overdue,
      current: t.current + r.bucket_current,
      d1_30: t.d1_30 + r.bucket_1_30,
      d31_60: t.d31_60 + r.bucket_31_60,
      d61_90: t.d61_90 + r.bucket_61_90,
      d90: t.d90 + r.bucket_90_plus,
    }),
    { balance: 0, overdue: 0, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90: 0 },
  );
}
