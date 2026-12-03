/**
 * Carrito mayorista: guarda precio de detalle y escalas de cada presentación, y
 * calcula el precio por unidad con el TOTAL de unidades del carrito. Vista previa;
 * la base recalcula al crear el pedido.
 */
import { clampQuantity, MAX_LINES, type CartItem } from "@/features/carrito/cart-math";
import { nextTierThreshold, tierPrice, type Tier } from "@/lib/pricing";

export type WholesaleItem = Omit<CartItem, "unitPrice"> & { retailPrice: number; tiers: Tier[] };

export function wholesaleUnits(items: Pick<WholesaleItem, "quantity">[]): number {
  return items.reduce((n, i) => n + i.quantity, 0);
}

/** Líneas con el precio de la escala que corresponde al total del carrito. */
export function pricedWholesale(items: WholesaleItem[]): CartItem[] {
  const units = wholesaleUnits(items);
  return items.map(({ retailPrice, tiers, ...rest }) => ({
    ...rest,
    unitPrice: tierPrice(retailPrice, tiers, units, "wholesale"),
  }));
}

export type WholesaleProgress = {
  units: number;
  minQty: number;
  /** Unidades que faltan para el mínimo del pedido (0 si ya llega). */
  missingForMin: number;
  /** Próximo umbral de escala, si existe. */
  nextThreshold: number | null;
};

export function wholesaleProgress(items: WholesaleItem[], minQty: number): WholesaleProgress {
  const units = wholesaleUnits(items);
  return {
    units,
    minQty,
    missingForMin: Math.max(minQty - units, 0),
    nextThreshold: nextTierThreshold(
      items.map((i) => i.tiers),
      units,
    ),
  };
}

export function addWholesale(items: WholesaleItem[], item: WholesaleItem): WholesaleItem[] {
  const existing = items.find((i) => i.variantId === item.variantId);
  if (existing) {
    return items.map((i) =>
      i.variantId === item.variantId
        ? {
            ...i,
            quantity: clampQuantity(i.quantity + item.quantity),
            tiers: item.tiers,
            retailPrice: item.retailPrice,
          }
        : i,
    );
  }
  if (items.length >= MAX_LINES) return items;
  return [...items, { ...item, quantity: clampQuantity(item.quantity) }];
}

export function setWholesaleQty(items: WholesaleItem[], variantId: string, qty: number): WholesaleItem[] {
  if (qty <= 0) return items.filter((i) => i.variantId !== variantId);
  return items.map((i) => (i.variantId === variantId ? { ...i, quantity: clampQuantity(qty) } : i));
}
