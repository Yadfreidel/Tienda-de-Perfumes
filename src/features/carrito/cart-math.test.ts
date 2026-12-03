import { describe, expect, it } from "vitest";
import { addItem, cartTotals, setQuantity, type CartItem } from "./cart-math";

const item = (over: Partial<CartItem> = {}): CartItem => ({
  variantId: "v1",
  productId: "p1",
  productSlug: "perfume-a",
  name: "Perfume A",
  brand: "Marca",
  variantLabel: "100 ml",
  unitPrice: 2500,
  imageUrl: null,
  quantity: 1,
  ...over,
});

describe("carrito", () => {
  it("suma cantidades de la misma variante", () => {
    const items = addItem(addItem([], item()), item({ quantity: 2 }));
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe(3);
  });

  it("calcula subtotal y total sin errores de coma flotante", () => {
    const items = [item({ unitPrice: 0.1, quantity: 3 }), item({ variantId: "v2", unitPrice: 0.2 })];
    expect(cartTotals(items).subtotal).toBe(0.5);
  });

  it("ejemplo del pedido: 2 × 2,500 + 1 × 1,800 = 6,800", () => {
    const items = [item({ quantity: 2 }), item({ variantId: "v2", unitPrice: 1800 })];
    expect(cartTotals(items)).toEqual({ count: 3, subtotal: 6800, shipping: 0, total: 6800 });
  });

  it("cobra envío por zona y lo regala sobre el mínimo", () => {
    const zone = { name: "DN", cost: 200 };
    const small = [item({ unitPrice: 1000 })];
    expect(cartTotals(small, { method: "delivery", zone, freeShippingOver: 5000 }).total).toBe(1200);
    const big = [item({ unitPrice: 5000 })];
    expect(cartTotals(big, { method: "delivery", zone, freeShippingOver: 5000 }).shipping).toBe(0);
    expect(cartTotals(small, { method: "pickup", zone }).shipping).toBe(0);
  });

  it("cantidad 0 elimina la línea y el máximo es 999", () => {
    const items = [item()];
    expect(setQuantity(items, "v1", 0)).toEqual([]);
    expect(setQuantity(items, "v1", 5000)[0].quantity).toBe(999);
  });
});
