import { describe, expect, it } from "vitest";
import { pricePerMl, quickCashAmounts, settle, ticketTotals, tierPrice, type TicketLine } from "./ticket-math";

const line = (over: Partial<TicketLine> = {}): TicketLine => ({
  key: over.key ?? "a",
  variant_id: "v1",
  product_name: "Prueba",
  variant_label: "100 ml",
  sku: "T-100",
  kind: "bottle",
  size_ml: 100,
  sale_unit: "unit",
  quantity: 1,
  retail_price: 1800,
  tiers: [],
  discount: 0,
  available: 10,
  ...over,
});

const base = { priceList: "retail" as const, invoiceDiscount: 0, shippingCost: 0, taxRate: 18, pricesIncludeTax: true };

describe("ticketTotals (igual que create_invoice)", () => {
  it("ITBIS incluido: 1 × 1,800 → impuesto 274.58", () => {
    const t = ticketTotals([line()], base);
    expect(t.total).toBe(1800);
    expect(t.tax).toBe(274.58);
  });

  it("ITBIS aparte se suma al total", () => {
    const t = ticketTotals([line()], { ...base, pricesIncludeTax: false });
    expect(t.tax).toBe(324);
    expect(t.total).toBe(2124);
  });

  it("descuentos por línea y por factura, más envío sin ITBIS", () => {
    const t = ticketTotals([line({ quantity: 2, discount: 100 })], {
      ...base,
      taxRate: 0,
      invoiceDiscount: 200,
      shippingCost: 250,
    });
    expect(t.subtotal).toBe(3500);
    expect(t.total).toBe(3550);
    expect(t.lineDiscount).toBe(100);
  });

  it("un descuento no puede pasar del importe", () => {
    const t = ticketTotals([line({ discount: 5000 })], { ...base, taxRate: 0, invoiceDiscount: 9999 });
    expect(t.total).toBe(0);
  });

  it("ml sueltos: 15 ml de un frasco de 1,800 / 100 ml", () => {
    expect(pricePerMl(1800, 100)).toBe(18);
    const t = ticketTotals([line({ sale_unit: "ml", quantity: 15 })], { ...base, taxRate: 0 });
    expect(t.total).toBe(270);
  });

  it("mayoreo: la escala usa el total de unidades del ticket, aunque sean productos distintos", () => {
    const tiers = [
      { min_qty: 6, max_qty: 11, unit_price: 1500 },
      { min_qty: 12, max_qty: null, unit_price: 1400 },
    ];
    expect(tierPrice(1800, tiers, 5, "wholesale")).toBe(1800);
    expect(tierPrice(1800, tiers, 6, "wholesale")).toBe(1500);
    expect(tierPrice(1800, tiers, 30, "wholesale")).toBe(1400);
    expect(tierPrice(1800, tiers, 30, "retail")).toBe(1800);
    const t = ticketTotals(
      [line({ key: "a", quantity: 4, tiers }), line({ key: "b", variant_id: "v2", quantity: 2, tiers })],
      {
        ...base,
        taxRate: 0,
        priceList: "wholesale",
      },
    );
    expect(t.total).toBe(9000);
  });
});

describe("settle", () => {
  it("pago mixto con vuelto", () => {
    const s = settle(3600, [
      { method: "card", amount: 1000 },
      { method: "cash", amount: 3000 },
    ]);
    expect(s).toMatchObject({ cashApplied: 2600, change: 400, paid: 3600, balance: 0, error: null });
  });

  it("lo que falta queda a crédito", () => {
    expect(settle(1800, [{ method: "cash", amount: 500 }]).balance).toBe(1300);
  });

  it("tarjeta por encima del total es un error", () => {
    expect(settle(1000, [{ method: "card", amount: 1500 }]).error).toMatch(/superan/);
  });

  it("billetes sugeridos", () => {
    expect(quickCashAmounts(1850)).toEqual([1850, 1900, 2000]);
    expect(quickCashAmounts(320)).toEqual([320, 400, 500, 1000]);
    expect(quickCashAmounts(0)).toEqual([]);
  });
});
