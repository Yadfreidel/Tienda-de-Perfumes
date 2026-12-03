/**
 * Cálculos del carrito (vista previa en el navegador). El total oficial lo
 * calcula la base de datos al crear el pedido; esto es solo lo que se muestra
 * mientras el cliente arma su carrito. Se suma en centavos enteros.
 */
import { fromCents, toCents } from "@/lib/format/money";

export const MAX_QTY_PER_LINE = 999;
export const MAX_LINES = 50;

export type CartItem = {
  variantId: string;
  productId: string;
  productSlug: string;
  name: string;
  brand: string | null;
  variantLabel: string;
  unitPrice: number;
  imageUrl: string | null;
  quantity: number;
};

export type ShippingZone = { name: string; cost: number };

export function clampQuantity(qty: number): number {
  if (!Number.isFinite(qty)) return 1;
  return Math.min(MAX_QTY_PER_LINE, Math.max(1, Math.floor(qty)));
}

export function lineTotal(item: Pick<CartItem, "unitPrice" | "quantity">): number {
  return fromCents(toCents(item.unitPrice) * item.quantity);
}

export function cartCount(items: CartItem[]): number {
  return items.reduce((n, i) => n + i.quantity, 0);
}

export function cartSubtotal(items: CartItem[]): number {
  return fromCents(items.reduce((sum, i) => sum + toCents(i.unitPrice) * i.quantity, 0));
}

export function shippingFor(
  subtotal: number,
  method: "pickup" | "delivery",
  zone: ShippingZone | undefined,
  freeShippingOver: number | null,
): number {
  if (method === "pickup" || !zone) return 0;
  if (freeShippingOver !== null && subtotal >= freeShippingOver) return 0;
  return zone.cost;
}

export function cartTotals(
  items: CartItem[],
  options: {
    method: "pickup" | "delivery";
    zone?: ShippingZone;
    freeShippingOver?: number | null;
  } = { method: "pickup" },
) {
  const subtotal = cartSubtotal(items);
  const shipping = shippingFor(subtotal, options.method, options.zone, options.freeShippingOver ?? null);
  return { count: cartCount(items), subtotal, shipping, total: fromCents(toCents(subtotal) + toCents(shipping)) };
}

/** Agrega o suma una línea; respeta los límites. */
export function addItem(items: CartItem[], item: CartItem): CartItem[] {
  const existing = items.find((i) => i.variantId === item.variantId);
  if (existing) {
    return items.map((i) =>
      i.variantId === item.variantId ? { ...i, quantity: clampQuantity(i.quantity + item.quantity) } : i,
    );
  }
  if (items.length >= MAX_LINES) return items;
  return [...items, { ...item, quantity: clampQuantity(item.quantity) }];
}

export function setQuantity(items: CartItem[], variantId: string, qty: number): CartItem[] {
  if (qty <= 0) return items.filter((i) => i.variantId !== variantId);
  return items.map((i) => (i.variantId === variantId ? { ...i, quantity: clampQuantity(qty) } : i));
}
