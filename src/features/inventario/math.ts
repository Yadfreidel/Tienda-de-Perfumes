/**
 * Cálculos de inventario para VISTA PREVIA en el panel. La base de datos
 * (receive_purchase_order) es la que guarda el valor oficial con la misma fórmula:
 *
 *   costo_real = precio_suplidor × tasa + (gastos_del_contenedor / unidades_del_contenedor)
 */
import { fromCents, toCents } from "@/lib/format/money";

export type PurchasePreviewInput = {
  currency: string;
  localCurrency: string;
  rate: number;
  items: { quantity: number; supplierUnitCost: number }[];
  costs: { amount: number; currency: string }[];
};

export type PurchasePreview = {
  totalUnits: number;
  /** Gastos del contenedor en moneda local. */
  extraTotal: number;
  extraPerUnit: number;
  /** Costo real por frasco de cada línea, en moneda local. */
  unitCosts: number[];
  /** Total de la compra (mercancía + gastos) en moneda local. */
  grandTotal: number;
  /** Gastos en una moneda que no es la local ni la de la compra. */
  invalidCostCurrency: boolean;
};

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

export function previewPurchase(input: PurchasePreviewInput): PurchasePreview {
  const rate = input.currency === input.localCurrency ? 1 : input.rate;
  const totalUnits = input.items.reduce((s, i) => s + (i.quantity > 0 ? i.quantity : 0), 0);
  let invalidCostCurrency = false;
  const extraTotal = input.costs.reduce((s, c) => {
    if (c.currency === input.localCurrency) return s + c.amount;
    if (c.currency === input.currency) return s + c.amount * rate;
    invalidCostCurrency = true;
    return s;
  }, 0);
  const extraPerUnit = totalUnits > 0 ? extraTotal / totalUnits : 0;
  const unitCosts = input.items.map((i) => round4(i.supplierUnitCost * rate + extraPerUnit));
  const grandTotal = fromCents(
    input.items.reduce((s, i, idx) => s + toCents(unitCosts[idx] * Math.max(0, i.quantity)), 0),
  );
  return { totalUnits, extraTotal, extraPerUnit: round4(extraPerUnit), unitCosts, grandTotal, invalidCostCurrency };
}

/** Variación porcentual entre dos costos (null si no hay anterior). */
export function changePct(previous: number | null | undefined, current: number): number | null {
  if (previous == null || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 10_000) / 100;
}

/** Margen bruto sobre el precio de venta, en %. */
export function marginPct(price: number, cost: number): number | null {
  if (price <= 0) return null;
  return Math.round(((price - cost) / price) * 10_000) / 100;
}

/**
 * Precio sugerido para mantener el MISMO margen que con el costo anterior,
 * redondeado hacia arriba al múltiplo indicado (RD$ 50 por defecto).
 */
export function suggestedPrice(price: number, previousCost: number, newCost: number, roundTo = 50): number {
  const margin = previousCost > 0 && price > 0 ? (price - previousCost) / price : 0;
  const raw = margin < 1 ? newCost / (1 - margin) : newCost;
  return Math.ceil(raw / roundTo) * roundTo;
}

/** "9 frascos + 50 ml" a partir de los ml que quedan. */
export function describeStock(remainingMl: number, sizeMl: number): string {
  if (sizeMl <= 0) return "—";
  const full = Math.floor(remainingMl / sizeMl + 1e-9);
  const open = Math.round((remainingMl - full * sizeMl) * 100) / 100;
  const parts = [`${full} ${full === 1 ? "frasco" : "frascos"}`];
  if (open > 0) parts.push(`${open} ml abierto`);
  return parts.join(" + ");
}
