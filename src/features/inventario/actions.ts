"use server";

/**
 * Acciones del panel de inventario. Escriben con la sesión del usuario: la base
 * (RLS y funciones con verificación de permisos) decide. Lo que cambia el stock
 * invalida la caché pública del catálogo para que "Agotado" se vea al instante.
 */
import { updateTag } from "next/cache";
import type { PostgrestError } from "@supabase/supabase-js";
import { TAGS } from "@/features/tienda/cache-tags";
import type { Json } from "@/lib/supabase/database.types";
import { getServerSupabase } from "@/lib/supabase/server";
import { toPayloadRow, type ImportRow } from "./import-parse";
import {
  adjustSchema,
  countSchema,
  purchaseCostSchema,
  purchaseHeaderSchema,
  purchaseItemSchema,
  supplierSchema,
  type AdjustInput,
  type CountInput,
  type PurchaseCostInput,
  type PurchaseHeaderInput,
  type PurchaseItemInput,
  type SupplierInput,
} from "./schemas";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

function dbError(error: PostgrestError | null, fallback = "No se pudo guardar"): string {
  if (!error) return fallback;
  if (error.message === "insufficient_stock") return "No hay suficiente existencia para esa salida";
  if (error.code === "23505") {
    if (/suppliers_name/.test(error.message)) return "Ya existe un suplidor con ese nombre";
    return "Ya existe un registro con esos datos";
  }
  if (error.code === "42501" || /row-level security|permission denied/i.test(error.message)) {
    return error.message.startsWith("La compra") || error.message.startsWith("Use ")
      ? error.message
      : "No tienes permiso para esta acción";
  }
  // Mensajes de las funciones de la base, ya en español.
  if (error.code === "22023" || error.code === "P0001") return error.message;
  return `${fallback}: ${error.message}`;
}

const first = (e: { issues: { message: string }[] }) => e.issues[0]?.message ?? "Datos inválidos";

// Suplidores --------------------------------------------------------------------

export async function saveSupplier(input: SupplierInput): Promise<ActionResult<{ id: string }>> {
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const { id, ...values } = parsed.data;
  const supabase = await getServerSupabase();
  const { data, error } = id
    ? await supabase.from("suppliers").update(values).eq("id", id).select("id").single()
    : await supabase.from("suppliers").insert(values).select("id").single();
  if (error || !data) return { ok: false, error: dbError(error) };
  return { ok: true, data: { id: data.id } };
}

// Compras -----------------------------------------------------------------------

export async function createPurchaseOrder(input: PurchaseHeaderInput): Promise<ActionResult<{ id: string }>> {
  const parsed = purchaseHeaderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.from("purchase_orders").insert(parsed.data).select("id").single();
  if (error || !data) return { ok: false, error: dbError(error, "No se pudo crear la compra") };
  return { ok: true, data: { id: data.id } };
}

export async function updatePurchaseOrder(id: string, input: PurchaseHeaderInput): Promise<ActionResult> {
  const parsed = purchaseHeaderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const supabase = await getServerSupabase();
  const { error, count } = await supabase
    .from("purchase_orders")
    .update(parsed.data, { count: "exact" })
    .eq("id", id)
    .eq("status", "draft");
  if (error || count === 0) return { ok: false, error: dbError(error, "La compra ya no se puede editar") };
  return { ok: true };
}

export async function setPurchaseNotes(id: string, notes: string): Promise<ActionResult> {
  const supabase = await getServerSupabase();
  const { error } = await supabase
    .from("purchase_orders")
    .update({ notes: notes.trim().slice(0, 1000) || null })
    .eq("id", id);
  if (error) return { ok: false, error: dbError(error) };
  return { ok: true };
}

export async function cancelPurchaseOrder(id: string): Promise<ActionResult> {
  const supabase = await getServerSupabase();
  const { error, count } = await supabase
    .from("purchase_orders")
    .update({ status: "cancelled" }, { count: "exact" })
    .eq("id", id)
    .eq("status", "draft");
  if (error || count === 0) return { ok: false, error: dbError(error, "Solo se cancelan compras en borrador") };
  return { ok: true };
}

export async function savePurchaseItem(input: PurchaseItemInput): Promise<ActionResult> {
  const parsed = purchaseItemSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const { id, ...values } = parsed.data;
  const supabase = await getServerSupabase();
  const { error } = id
    ? await supabase.from("purchase_items").update(values).eq("id", id)
    : await supabase.from("purchase_items").insert(values);
  if (error) return { ok: false, error: dbError(error) };
  return { ok: true };
}

export async function deletePurchaseItem(id: string): Promise<ActionResult> {
  const supabase = await getServerSupabase();
  const { error, count } = await supabase.from("purchase_items").delete({ count: "exact" }).eq("id", id);
  if (error || count === 0) return { ok: false, error: dbError(error, "No se pudo quitar la línea") };
  return { ok: true };
}

export async function savePurchaseCost(input: PurchaseCostInput): Promise<ActionResult> {
  const parsed = purchaseCostSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const supabase = await getServerSupabase();
  const { error } = await supabase.from("purchase_costs").insert(parsed.data);
  if (error) return { ok: false, error: dbError(error) };
  return { ok: true };
}

export async function deletePurchaseCost(id: string): Promise<ActionResult> {
  const supabase = await getServerSupabase();
  const { error, count } = await supabase.from("purchase_costs").delete({ count: "exact" }).eq("id", id);
  if (error || count === 0) return { ok: false, error: dbError(error, "No se pudo quitar el gasto") };
  return { ok: true };
}

export async function receivePurchaseOrder(id: string): Promise<ActionResult<{ lots: number; units: number }>> {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("receive_purchase_order", { p_id: id });
  if (error) return { ok: false, error: dbError(error, "No se pudo recibir la compra") };
  updateTag(TAGS.catalog);
  const r = data as { lots: number; units: number };
  return { ok: true, data: { lots: r.lots, units: r.units } };
}

// Existencias -------------------------------------------------------------------

export async function adjustStock(input: AdjustInput): Promise<ActionResult> {
  const parsed = adjustSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  const supabase = await getServerSupabase();
  const { error } = await supabase.rpc("adjust_stock", {
    p_variant: parsed.data.variant_id,
    p_units: parsed.data.units,
    p_reason: parsed.data.reason,
    p_note: parsed.data.note ?? undefined,
  });
  if (error) return { ok: false, error: dbError(error, "No se pudo ajustar") };
  updateTag(TAGS.catalog);
  return { ok: true };
}

export async function setStockCount(input: CountInput, sizeMl: number): Promise<ActionResult<{ deltaMl: number }>> {
  const parsed = countSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: first(parsed.error) };
  if (parsed.data.open_ml >= sizeMl) return { ok: false, error: "Los ml abiertos deben ser menos que un frasco" };
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("set_stock_count", {
    p_variant: parsed.data.variant_id,
    p_counted_ml: parsed.data.full_units * sizeMl + parsed.data.open_ml,
    p_note: parsed.data.note ?? undefined,
  });
  if (error) return { ok: false, error: dbError(error, "No se pudo guardar el conteo") };
  updateTag(TAGS.catalog);
  return { ok: true, data: { deltaMl: Number(data) } };
}

export async function setMinStock(variantId: string, minStock: number): Promise<ActionResult> {
  if (!Number.isInteger(minStock) || minStock < 0 || minStock > 100000) {
    return { ok: false, error: "Stock mínimo inválido" };
  }
  const supabase = await getServerSupabase();
  const { error, count } = await supabase
    .from("product_variants")
    .update({ min_stock: minStock }, { count: "exact" })
    .eq("id", variantId);
  if (error || count === 0) return { ok: false, error: dbError(error) };
  return { ok: true };
}

export async function setLotLocation(lotId: string, location: string): Promise<ActionResult> {
  const supabase = await getServerSupabase();
  const { error, count } = await supabase
    .from("stock_lots")
    .update({ location: location.trim().slice(0, 60) || null }, { count: "exact" })
    .eq("id", lotId);
  if (error || count === 0) return { ok: false, error: dbError(error) };
  return { ok: true };
}

export async function setCostAlertPct(pct: number): Promise<ActionResult> {
  if (!Number.isFinite(pct) || pct < 0 || pct > 1000) return { ok: false, error: "Porcentaje inválido" };
  const supabase = await getServerSupabase();
  const { error, count } = await supabase
    .from("store_settings")
    .update({ cost_alert_pct: pct }, { count: "exact" })
    .eq("id", 1);
  if (error || count === 0) return { ok: false, error: dbError(error) };
  updateTag(TAGS.settings);
  return { ok: true };
}

// Importación -------------------------------------------------------------------

export type ImportResult = {
  job_id: string;
  lots: number;
  units: number;
  products_created: number;
  variants_created: number;
  existing_skus: string[];
};

export async function importInventory(fileName: string, rows: ImportRow[]): Promise<ActionResult<ImportResult>> {
  if (rows.length === 0) return { ok: false, error: "No hay filas para importar" };
  if (rows.length > 5000) return { ok: false, error: "Máximo 5,000 filas por importación" };
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("import_inventory", {
    p_payload: { file_name: fileName.slice(0, 200), rows: rows.map(toPayloadRow) } as unknown as Json,
  });
  if (error) return { ok: false, error: dbError(error, "No se pudo importar") };
  updateTag(TAGS.catalog);
  return { ok: true, data: data as unknown as ImportResult };
}

export async function revertImport(jobId: string): Promise<ActionResult> {
  const supabase = await getServerSupabase();
  const { error } = await supabase.rpc("revert_import", { p_job: jobId });
  if (error) return { ok: false, error: dbError(error, "No se pudo deshacer") };
  updateTag(TAGS.catalog);
  return { ok: true };
}

/** Fotos en bloque: asocia una imagen ya subida al producto de un código. */
export async function setProductImageBySku(sku: string, imageUrl: string): Promise<ActionResult<{ product: string }>> {
  if (!/^https:\/\//.test(imageUrl)) return { ok: false, error: "URL inválida" };
  const supabase = await getServerSupabase();
  const { data: variant, error: vError } = await supabase
    .from("product_variants")
    .select("product_id, products(name)")
    .ilike("sku", sku.trim())
    .maybeSingle();
  if (vError) return { ok: false, error: dbError(vError) };
  if (!variant) return { ok: false, error: `No existe el código ${sku}` };
  const { error, count } = await supabase
    .from("products")
    .update({ image_url: imageUrl }, { count: "exact" })
    .eq("id", variant.product_id);
  if (error || count === 0) return { ok: false, error: dbError(error) };
  updateTag(TAGS.catalog);
  return { ok: true, data: { product: variant.products?.name ?? sku } };
}

// Lista de espera ------------------------------------------------------------------

export async function markWaitlistNotified(ids: string[], notified: boolean): Promise<ActionResult> {
  if (ids.length === 0) return { ok: true };
  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { error } = await supabase
    .from("waitlist")
    .update({
      notified_at: notified ? new Date().toISOString() : null,
      notified_by: notified ? (user?.id ?? null) : null,
    })
    .in("id", ids);
  if (error) return { ok: false, error: dbError(error) };
  return { ok: true };
}
