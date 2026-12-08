import "server-only";

/**
 * Datos de un ticket (impresión y PDF). Se leen con la sesión del usuario: si
 * RLS no le deja ver la factura, devuelve null. Nunca incluye costos.
 */
import { getStoreSettings, getTheme } from "@/features/tienda/data";
import { getServerSupabase } from "@/lib/supabase/server";
import type { TypedSupabase } from "@/lib/supabase/server";
import type { PaymentMethod } from "./ticket-math";

export type TicketData = Awaited<ReturnType<typeof loadTicket>> & object;

export async function loadTicket(id: string, client?: TypedSupabase) {
  const supabase = client ?? (await getServerSupabase());
  const [inv, items, payments, settings, theme] = await Promise.all([
    supabase
      .from("invoices")
      .select("*, cashier:profiles!invoices_cashier_id_fkey(full_name, email)")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("invoice_items")
      .select(
        "line_no, product_name, variant_label, sku, sale_unit, quantity, unit_price, discount, line_total, returned_quantity",
      )
      .eq("invoice_id", id)
      .order("line_no"),
    supabase
      .from("payments")
      .select("kind, method, amount, tendered, reference, created_at")
      .eq("invoice_id", id)
      .order("created_at"),
    getStoreSettings(),
    getTheme(),
  ]);
  if (inv.error || items.error || payments.error || !inv.data) return null;
  const cashier = inv.data.cashier as { full_name: string | null; email: string | null } | null;
  return {
    invoice: inv.data,
    cashierName: cashier?.full_name ?? cashier?.email ?? "",
    items: items.data ?? [],
    payments: (payments.data ?? []).map((p) => ({ ...p, method: p.method as PaymentMethod })),
    settings,
    logoUrl: theme.logo_url,
  };
}
