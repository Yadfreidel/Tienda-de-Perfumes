import { describe, expect, it } from "vitest";
import { nextTierThreshold, tierPrice } from "@/lib/pricing";
import { addWholesale, pricedWholesale, wholesaleProgress, type WholesaleItem } from "./cart";

const tiersA = [
  { min_qty: 6, max_qty: 11, unit_price: 1500 },
  { min_qty: 12, max_qty: null, unit_price: 1400 },
];
const item = (variantId: string, quantity: number, retailPrice: number, tiers = tiersA): WholesaleItem => ({
  variantId,
  productId: "p",
  productSlug: "p",
  name: variantId,
  brand: null,
  variantLabel: "100 ml",
  imageUrl: null,
  quantity,
  retailPrice,
  tiers,
});

describe("carrito mayorista (misma regla que la base)", () => {
  it("la escala usa el total de unidades del carrito", () => {
    const priced = pricedWholesale([
      item("A", 4, 1800),
      item("B", 2, 1000, [{ min_qty: 6, max_qty: null, unit_price: 900 }]),
    ]);
    expect(priced.map((p) => p.unitPrice)).toEqual([1500, 900]);
  });

  it("por debajo de la primera escala, precio de detalle", () => {
    expect(pricedWholesale([item("A", 5, 1800)])[0].unitPrice).toBe(1800);
    expect(tierPrice(1800, tiersA, 30, "retail")).toBe(1800);
  });

  it("progreso: faltantes para el mínimo y próxima escala", () => {
    expect(wholesaleProgress([item("A", 4, 1800)], 6)).toEqual({
      units: 4,
      minQty: 6,
      missingForMin: 2,
      nextThreshold: 6,
    });
    expect(wholesaleProgress([item("A", 8, 1800)], 6).nextThreshold).toBe(12);
    expect(nextTierThreshold([tiersA], 12)).toBeNull();
  });

  it("agregar la misma presentación suma cantidades", () => {
    const list = addWholesale(addWholesale([], item("A", 6, 1800)), item("A", 6, 1800));
    expect(list).toHaveLength(1);
    expect(list[0].quantity).toBe(12);
  });
});
