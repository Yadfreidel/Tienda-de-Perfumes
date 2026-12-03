import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/features/tienda/normalize";
import type { TicketData } from "./ticket-data";
import { renderTicketPdf } from "./ticket-pdf";

const data = {
  invoice: {
    code: "F-000123",
    status: "issued",
    created_at: "2026-12-03T18:30:00Z",
    customer_name: "María Peña — Señora Ñoño ✨",
    customer_rnc: "001-0000000-1",
    price_list: "retail",
    subtotal: 3500,
    line_discount_total: 100,
    invoice_discount: 200,
    shipping_cost: 250,
    tax_rate: 18,
    prices_include_tax: true,
    tax_total: 503.39,
    total: 3550,
    paid_total: 3550,
    refunded_total: 0,
    balance: 0,
    change_given: 450,
    void_reason: null,
  },
  cashierName: "Cajero de prueba",
  items: [
    {
      line_no: 1,
      product_name: "Oud Imperial · Edición limitada con un nombre muy largo para probar el ajuste de línea",
      variant_label: "100 ml",
      sku: "L7-OI-100",
      sale_unit: "unit",
      quantity: 2,
      unit_price: 1800,
      discount: 100,
      line_total: 3500,
      returned_quantity: 0,
    },
  ],
  payments: [
    { kind: "payment", method: "card", amount: 1000, tendered: null, reference: "1234", created_at: "" },
    { kind: "payment", method: "cash", amount: 2550, tendered: 3000, reference: null, created_at: "" },
  ],
  settings: { ...DEFAULT_SETTINGS, rnc: "131-00000-1", address: "Av. Winston Churchill, Santo Domingo" },
  logoUrl: null,
} as unknown as TicketData;

describe("PDF del ticket", () => {
  it.each([58, 80] as const)("genera un PDF válido de %i mm con acentos, ñ y símbolos", async (width) => {
    const bytes = await renderTicketPdf(data, width);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    const { width: w, height: h } = doc.getPage(0).getSize();
    expect(Math.round((w / 72) * 25.4)).toBe(width);
    expect(h).toBeGreaterThan(200);
    expect(doc.getTitle()).toBe("Factura F-000123");
  });

  it("ignora un logo dañado en vez de fallar", async () => {
    const bytes = await renderTicketPdf(data, 80, { bytes: new Uint8Array([1, 2, 3]), type: "png" });
    expect(bytes.byteLength).toBeGreaterThan(500);
  });
});
