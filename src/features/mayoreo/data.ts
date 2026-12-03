import "server-only";

/**
 * Datos del mayoreo. Se leen con la sesión del usuario: RLS solo entrega escalas
 * (price_tiers) a mayoristas aprobados y personal, o a todos si el dueño activó
 * wholesale_public. Usar dentro de Suspense (lee cookies).
 */
import { normalizeProduct } from "@/features/tienda/normalize";
import type { CatalogProduct, StoreSettings } from "@/features/tienda/types";
import { isStaff, type Access } from "@/lib/permissions/access";
import type { Tier } from "@/lib/pricing";
import { getServerSupabase } from "@/lib/supabase/server";

export type WholesaleProduct = CatalogProduct & { tiers: Record<string, Tier[]> };

export type ApplicationStatus = {
  id: string;
  status: "pending" | "approved" | "rejected";
  business_name: string;
  created_at: string;
  review_note: string | null;
};

/** ¿Puede ver precios y pedir al por mayor? */
export function canBuyWholesale(access: Access, settings: Pick<StoreSettings, "wholesale_public">): boolean {
  return settings.wholesale_public || access.roles.includes("wholesale") || isStaff(access);
}

export async function getWholesaleCatalog(): Promise<WholesaleProduct[]> {
  const supabase = await getServerSupabase();
  const { data: rows, error } = await supabase
    .from("catalog_products")
    .select("*")
    .eq("active", true)
    .order("name")
    .limit(500);
  if (error) throw new Error(`No se pudo cargar el catálogo mayorista: ${error.message}`);
  const products = (rows ?? []).map(normalizeProduct);
  const variantIds = products.flatMap((p) => p.variants.filter((v) => v.kind === "bottle").map((v) => v.id));

  const tiersByVariant: Record<string, Tier[]> = {};
  for (let i = 0; i < variantIds.length; i += 200) {
    const { data: tiers, error: tErr } = await supabase
      .from("price_tiers")
      .select("variant_id, min_qty, max_qty, unit_price")
      .eq("active", true)
      .in("variant_id", variantIds.slice(i, i + 200))
      .order("min_qty");
    if (tErr) throw new Error(`No se pudieron cargar los precios mayoristas: ${tErr.message}`);
    for (const t of tiers ?? []) {
      (tiersByVariant[t.variant_id] ??= []).push({
        min_qty: t.min_qty,
        max_qty: t.max_qty,
        unit_price: Number(t.unit_price),
      });
    }
  }

  // Solo frascos: los decants no se venden al por mayor.
  return products
    .map((p) => ({ ...p, variants: p.variants.filter((v) => v.kind === "bottle") }))
    .filter((p) => p.variants.length > 0)
    .map((p) => ({
      ...p,
      tiers: Object.fromEntries(p.variants.map((v) => [v.id, tiersByVariant[v.id] ?? []])),
    }));
}

export async function getMyApplication(userId: string): Promise<ApplicationStatus | null> {
  const supabase = await getServerSupabase();
  const { data } = await supabase
    .from("wholesale_applications")
    .select("id, status, business_name, created_at, review_note")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as ApplicationStatus | null) ?? null;
}
