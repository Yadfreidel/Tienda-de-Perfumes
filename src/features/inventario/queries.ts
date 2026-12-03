"use client";

/**
 * Lecturas del panel de inventario (navegador, con la sesión del usuario).
 * Lo que el usuario no tenga permiso de ver, RLS lo devuelve vacío.
 */
import { getBrowserSupabase } from "@/lib/supabase/client";

export const INV_PAGE = 25;

const clean = (s: string) => s.trim().replace(/[,()%*\\]/g, " ");

export type StockRow = {
  variant_id: string;
  product_id: string;
  product_name: string;
  brand_name: string | null;
  sku: string;
  barcode: string | null;
  size_ml: number;
  min_stock: number;
  active: boolean;
  remaining_ml: number;
  full_units: number;
  open_ml: number;
  lot_count: number;
  low_stock: boolean;
  locations: string[] | null;
  decant_count: number;
};

export async function fetchStock(opts: { search: string; lowOnly: boolean; page: number }) {
  let q = getBrowserSupabase()
    .from("inventory_levels")
    .select("*", { count: "exact" })
    .eq("active", true)
    .order("low_stock", { ascending: false })
    .order("product_name")
    .order("size_ml", { ascending: false });
  const s = clean(opts.search);
  if (s) q = q.or(`product_name.ilike.%${s}%,sku.ilike.%${s}%,brand_name.ilike.%${s}%,barcode.ilike.%${s}%`);
  if (opts.lowOnly) q = q.eq("low_stock", true);
  const from = (opts.page - 1) * INV_PAGE;
  const { data, error, count } = await q.range(from, from + INV_PAGE - 1);
  if (error) throw error;
  return {
    rows: data.map((r) => ({
      ...r,
      size_ml: Number(r.size_ml),
      remaining_ml: Number(r.remaining_ml),
      full_units: Number(r.full_units),
      open_ml: Number(r.open_ml),
      lot_count: Number(r.lot_count),
      decant_count: Number(r.decant_count),
    })) as StockRow[],
    total: count ?? 0,
  };
}

export async function fetchLots(variantId: string) {
  const supabase = getBrowserSupabase();
  const [lots, moves] = await Promise.all([
    supabase
      .from("stock_lots")
      .select("id, code, source, size_ml, initial_ml, remaining_ml, location, received_at")
      .eq("variant_id", variantId)
      .gt("remaining_ml", 0)
      .order("received_at"),
    supabase
      .from("stock_movements")
      .select("id, kind, quantity_ml, reason, note, created_at, lot_id, stock_lots(code)")
      .in("variant_id", [variantId])
      .order("created_at", { ascending: false })
      .limit(15),
  ]);
  if (lots.error) throw lots.error;
  if (moves.error) throw moves.error;
  return { lots: lots.data, moves: moves.data };
}

export type BottleOption = {
  variant_id: string;
  product_name: string;
  brand_name: string | null;
  sku: string;
  size_ml: number;
};

/** Busca frascos (no decants) por nombre, marca o código. */
export async function searchBottles(search: string): Promise<BottleOption[]> {
  let q = getBrowserSupabase()
    .from("inventory_levels")
    .select("variant_id, product_name, brand_name, sku, size_ml")
    .order("product_name")
    .limit(20);
  const s = clean(search);
  if (s) q = q.or(`product_name.ilike.%${s}%,sku.ilike.%${s}%,brand_name.ilike.%${s}%,barcode.eq.${s}`);
  const { data, error } = await q;
  if (error) throw error;
  return data.map((r) => ({
    variant_id: r.variant_id!,
    product_name: r.product_name!,
    brand_name: r.brand_name,
    sku: r.sku!,
    size_ml: Number(r.size_ml),
  }));
}

export async function fetchSuppliers(includeInactive = true) {
  let q = getBrowserSupabase().from("suppliers").select("*").order("name");
  if (!includeInactive) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw error;
  return data;
}

export async function fetchLocalCurrency() {
  const { data, error } = await getBrowserSupabase()
    .from("store_settings")
    .select("currency_code, cost_alert_pct")
    .eq("id", 1)
    .single();
  if (error) throw error;
  return { currency: data.currency_code, alertPct: Number(data.cost_alert_pct) };
}
