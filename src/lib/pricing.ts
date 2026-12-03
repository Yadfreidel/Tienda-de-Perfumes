/**
 * Escalas de precio mayorista. Regla única (igual que private.variant_price en la
 * base): la escala se elige por el TOTAL de unidades del pedido o ticket, y cada
 * producto usa sus propias escalas. Sin escala que aplique, precio de detalle.
 */
export type Tier = { min_qty: number; max_qty: number | null; unit_price: number };

export function tierPrice(retail: number, tiers: Tier[], totalUnits: number, list: "retail" | "wholesale"): number {
  if (list !== "wholesale") return retail;
  const tier = [...tiers]
    .filter((t) => t.min_qty <= totalUnits && (t.max_qty === null || totalUnits <= t.max_qty))
    .sort((a, b) => b.min_qty - a.min_qty)[0];
  return tier ? Number(tier.unit_price) : retail;
}

/** Próximo umbral de escala por encima de la cantidad actual (o null si ya está en la última). */
export function nextTierThreshold(tierLists: Tier[][], totalUnits: number): number | null {
  const next = tierLists
    .flat()
    .map((t) => t.min_qty)
    .filter((m) => m > totalUnits)
    .sort((a, b) => a - b)[0];
  return next ?? null;
}
