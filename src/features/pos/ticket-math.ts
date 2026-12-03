/**
 * Cálculo del ticket en el navegador: es solo una vista previa. La base de datos
 * (create_invoice) recalcula todo con sus propios precios; las reglas son las
 * mismas y se trabaja en centavos enteros para no arrastrar errores de float.
 */
import { tierPrice, type Tier } from "@/lib/pricing";

export { tierPrice, type Tier };

export type PriceList = "retail" | "wholesale";
export type SaleUnit = "unit" | "ml";
export type PaymentMethod = "cash" | "transfer" | "card";

export type TicketLine = {
  key: string;
  variant_id: string;
  product_name: string;
  variant_label: string;
  sku: string;
  kind: "bottle" | "decant";
  size_ml: number;
  sale_unit: SaleUnit;
  quantity: number;
  retail_price: number;
  tiers: Tier[];
  /** Descuento de la línea, en pesos. */
  discount: number;
  /** Unidades disponibles al momento de agregar (solo informativo). */
  available: number;
};

export type TicketSettings = {
  priceList: PriceList;
  invoiceDiscount: number;
  shippingCost: number;
  taxRate: number;
  pricesIncludeTax: boolean;
};

export type LineTotals = { unitPrice: number; listPrice: number; gross: number; discount: number; total: number };

export type TicketTotals = {
  lines: Map<string, LineTotals>;
  lineDiscount: number;
  subtotal: number;
  invoiceDiscount: number;
  shipping: number;
  tax: number;
  total: number;
};

export const PAYMENT_METHODS: Record<PaymentMethod, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  card: "Tarjeta",
};

const cents = (v: number) => Math.round(v * 100);
const pesos = (c: number) => c / 100;

/** Precio por ml de un frasco (redondeado a centavos, igual que la base). */
export function pricePerMl(retail: number, sizeMl: number): number {
  return pesos(Math.round(cents(retail) / sizeMl));
}

export function ticketTotals(lines: TicketLine[], s: TicketSettings): TicketTotals {
  // La escala se elige por el total de unidades del ticket (mezcla de productos), igual que la base.
  const totalUnits = lines.reduce((n, l) => n + (l.sale_unit === "unit" ? l.quantity : 0), 0);

  const out = new Map<string, LineTotals>();
  let subtotalC = 0;
  let lineDiscC = 0;
  for (const l of lines) {
    const listPrice = l.sale_unit === "ml" ? pricePerMl(l.retail_price, l.size_ml) : l.retail_price;
    const unitPrice = l.sale_unit === "ml" ? listPrice : tierPrice(l.retail_price, l.tiers, totalUnits, s.priceList);
    const grossC = Math.round(cents(unitPrice) * l.quantity);
    const discC = Math.min(Math.max(cents(l.discount || 0), 0), grossC);
    out.set(l.key, {
      unitPrice,
      listPrice,
      gross: pesos(grossC),
      discount: pesos(discC),
      total: pesos(grossC - discC),
    });
    subtotalC += grossC - discC;
    lineDiscC += discC;
  }

  const invDiscC = Math.min(Math.max(cents(s.invoiceDiscount || 0), 0), subtotalC);
  const baseC = subtotalC - invDiscC;
  const rate = s.taxRate / 100;
  let taxC: number;
  let totalC: number;
  if (s.pricesIncludeTax) {
    totalC = baseC;
    taxC = Math.round(baseC - baseC / (1 + rate));
  } else {
    taxC = Math.round(baseC * rate);
    totalC = baseC + taxC;
  }
  const shipC = Math.max(cents(s.shippingCost || 0), 0);
  totalC += shipC;

  return {
    lines: out,
    lineDiscount: pesos(lineDiscC),
    subtotal: pesos(subtotalC),
    invoiceDiscount: pesos(invDiscC),
    shipping: pesos(shipC),
    tax: pesos(taxC),
    total: pesos(totalC),
  };
}

export type PaymentDraft = { method: PaymentMethod; amount: number; reference?: string };

export type Settlement = {
  nonCash: number;
  cashIn: number;
  cashApplied: number;
  change: number;
  paid: number;
  balance: number;
  /** Mensaje si los pagos no son válidos. */
  error: string | null;
};

/** Reparte los pagos: tarjeta/transferencia no pasan del total; el efectivo da vuelto; lo que falta es crédito. */
export function settle(total: number, payments: PaymentDraft[]): Settlement {
  const totalC = cents(total);
  let nonCashC = 0;
  let cashInC = 0;
  for (const p of payments) {
    const a = cents(p.amount || 0);
    if (a <= 0) continue;
    if (p.method === "cash") cashInC += a;
    else nonCashC += a;
  }
  const error = nonCashC > totalC ? "Los pagos con tarjeta o transferencia superan el total" : null;
  const cashAppliedC = Math.max(Math.min(cashInC, totalC - nonCashC), 0);
  const paidC = Math.min(nonCashC, totalC) + cashAppliedC;
  return {
    nonCash: pesos(nonCashC),
    cashIn: pesos(cashInC),
    cashApplied: pesos(cashAppliedC),
    change: pesos(cashInC - cashAppliedC),
    paid: pesos(paidC),
    balance: pesos(Math.max(totalC - paidC, 0)),
    error,
  };
}

/** Billetes sugeridos para cobrar en efectivo (monto exacto y redondeos hacia arriba). */
export function quickCashAmounts(due: number): number[] {
  if (due <= 0) return [];
  const steps = [100, 200, 500, 1000, 2000];
  const set = new Set<number>([due]);
  for (const s of steps) {
    const v = Math.ceil(due / s) * s;
    if (v > due) set.add(v);
    if (set.size >= 4) break;
  }
  return [...set].sort((a, b) => a - b);
}

/** Cantidad legible: "2" o "15 ml". */
export function qtyLabel(saleUnit: string, quantity: number | string): string {
  const q = Number(quantity);
  return saleUnit === "ml" ? `${q} ml` : String(q);
}
