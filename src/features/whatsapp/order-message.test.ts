import { describe, expect, it } from "vitest";
import { buildOrderMessage, buildWhatsAppUrl } from "./order-message";

const ORDER = {
  number: "L7-000245",
  customer_name: "María Pérez",
  customer_phone: "8090000000",
  delivery_method: "delivery" as const,
  subtotal: 6800,
  shipping_cost: 0,
  total: 6800,
  items: [
    { product_name: "Perfume A", variant_label: "100 ml", quantity: 2, unit_price: 2500, line_total: 5000 },
    { product_name: "Perfume B", variant_label: "50 ml", quantity: 1, unit_price: 1800, line_total: 1800 },
  ],
};

describe("buildOrderMessage", () => {
  it("sigue exactamente el formato acordado", () => {
    expect(buildOrderMessage(ORDER)).toBe(
      [
        "Nuevo pedido L7-000245",
        "Cliente: María Pérez",
        "Teléfono: 809-000-0000",
        "Entrega: Envío a domicilio",
        "",
        "2 x Perfume A 100ml - RD$ 2,500 = RD$ 5,000",
        "1 x Perfume B 50ml - RD$ 1,800 = RD$ 1,800",
        "",
        "Total: RD$ 6,800",
      ].join("\n"),
    );
  });

  it("incluye zona, dirección, notas y envío cuando aplican", () => {
    const text = buildOrderMessage({
      ...ORDER,
      delivery_zone: "Distrito Nacional",
      delivery_address: "Calle 1 #2",
      notes: "Llamar antes",
      shipping_cost: 200,
      total: 7000,
    });
    expect(text).toContain("Zona: Distrito Nacional");
    expect(text).toContain("Dirección: Calle 1 #2");
    expect(text).toContain("Notas: Llamar antes");
    expect(text).toContain("Subtotal: RD$ 6,800\nEnvío: RD$ 200\nTotal: RD$ 7,000");
  });

  it("retiro en tienda no muestra dirección", () => {
    const text = buildOrderMessage({ ...ORDER, delivery_method: "pickup", delivery_address: "x" });
    expect(text).toContain("Entrega: Retiro en tienda");
    expect(text).not.toContain("Dirección");
  });

  it("muestra decants y centavos", () => {
    const text = buildOrderMessage({
      ...ORDER,
      items: [
        { product_name: "Oud", variant_label: "Decant 10 ml", quantity: 1, unit_price: 650.5, line_total: 650.5 },
      ],
    });
    expect(text).toContain("1 x Oud Decant 10ml - RD$ 650.50 = RD$ 650.50");
  });
});

describe("buildWhatsAppUrl", () => {
  it("codifica el texto y limpia el número", () => {
    const url = buildWhatsAppUrl("+1 (809) 000-0000", "Hola & adiós\nTotal: RD$ 5");
    expect(url).toBe("https://wa.me/18090000000?text=Hola%20%26%20adi%C3%B3s%0ATotal%3A%20RD%24%205");
  });
});

describe("pedido mayorista", () => {
  it("lo indica en la primera línea", () => {
    const msg = buildOrderMessage({
      number: "L7-000300",
      kind: "wholesale",
      customer_name: "Perfumería El Sol",
      customer_phone: "8095550303",
      delivery_method: "pickup",
      subtotal: 9000,
      shipping_cost: 0,
      total: 9000,
      items: [{ product_name: "Oud", variant_label: "100 ml", quantity: 6, unit_price: 1500, line_total: 9000 }],
    });
    expect(msg.split("\n")[0]).toBe("Nuevo pedido mayorista L7-000300");
  });
});
