"use client";

/**
 * Ticket en curso del POS, guardado en el dispositivo: si se recarga la página
 * o se cae la conexión, la venta no se pierde. Los precios son una vista previa;
 * la base de datos fija los definitivos al facturar.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { PosProduct } from "./queries";
import type { PriceList, SaleUnit, TicketLine } from "./ticket-math";

export type TicketCustomer = {
  id: string | null;
  name: string;
  phone: string;
  rnc: string;
  wholesale: boolean;
};

export type TicketOrder = { id: string; number: string };

type TicketState = {
  lines: TicketLine[];
  customer: TicketCustomer | null;
  priceList: PriceList;
  order: TicketOrder | null;
  invoiceDiscount: number;
  discountReason: string;
  shippingCost: number;
  notes: string;
  add: (p: PosProduct, saleUnit?: SaleUnit, quantity?: number) => void;
  setQuantity: (key: string, quantity: number) => void;
  setDiscount: (key: string, discount: number) => void;
  remove: (key: string) => void;
  setCustomer: (c: TicketCustomer | null) => void;
  setPriceList: (l: PriceList) => void;
  setInvoiceDiscount: (amount: number, reason?: string) => void;
  setShipping: (amount: number) => void;
  setNotes: (notes: string) => void;
  loadOrder: (order: TicketOrder, lines: TicketLine[], customer: TicketCustomer, shipping: number) => void;
  clear: () => void;
};

const EMPTY = {
  lines: [] as TicketLine[],
  customer: null,
  priceList: "retail" as PriceList,
  order: null,
  invoiceDiscount: 0,
  discountReason: "",
  shippingCost: 0,
  notes: "",
};

export function lineFromProduct(p: PosProduct, saleUnit: SaleUnit = "unit", quantity?: number): TicketLine {
  return {
    key: `${p.variant_id}:${saleUnit}:${saleUnit === "ml" ? crypto.randomUUID().slice(0, 8) : ""}`,
    variant_id: p.variant_id,
    product_name: p.product_name,
    variant_label: `${p.kind === "decant" ? "Decant " : ""}${Number(p.size_ml)} ml`,
    sku: p.sku,
    kind: p.kind,
    size_ml: Number(p.size_ml),
    sale_unit: saleUnit,
    quantity: quantity ?? (saleUnit === "ml" ? 5 : 1),
    retail_price: Number(p.retail_price),
    tiers: p.tiers,
    discount: 0,
    available: Number(p.available),
  };
}

export const useTicket = create<TicketState>()(
  persist(
    (set) => ({
      ...EMPTY,
      add: (p, saleUnit = "unit", quantity) =>
        set((s) => {
          // Mismo frasco/decant por unidad: suma a la línea existente.
          if (saleUnit === "unit") {
            const existing = s.lines.find((l) => l.variant_id === p.variant_id && l.sale_unit === "unit");
            if (existing) {
              return {
                lines: s.lines.map((l) =>
                  l.key === existing.key
                    ? { ...l, quantity: l.quantity + (quantity ?? 1), available: Number(p.available) }
                    : l,
                ),
              };
            }
          }
          return { lines: [...s.lines, lineFromProduct(p, saleUnit, quantity)] };
        }),
      setQuantity: (key, quantity) =>
        set((s) => ({
          lines:
            quantity <= 0
              ? s.lines.filter((l) => l.key !== key)
              : s.lines.map((l) =>
                  l.key === key ? { ...l, quantity: l.sale_unit === "unit" ? Math.round(quantity) : quantity } : l,
                ),
        })),
      setDiscount: (key, discount) =>
        set((s) => ({ lines: s.lines.map((l) => (l.key === key ? { ...l, discount: Math.max(discount, 0) } : l)) })),
      remove: (key) => set((s) => ({ lines: s.lines.filter((l) => l.key !== key) })),
      setCustomer: (customer) => set((s) => ({ customer, priceList: customer?.wholesale ? s.priceList : "retail" })),
      setPriceList: (priceList) => set({ priceList }),
      setInvoiceDiscount: (invoiceDiscount, reason) =>
        set((s) => ({ invoiceDiscount: Math.max(invoiceDiscount, 0), discountReason: reason ?? s.discountReason })),
      setShipping: (shippingCost) => set({ shippingCost: Math.max(shippingCost, 0) }),
      setNotes: (notes) => set({ notes }),
      loadOrder: (order, lines, customer, shippingCost) => set({ ...EMPTY, order, lines, customer, shippingCost }),
      clear: () => set({ ...EMPTY }),
    }),
    {
      name: "limen7-pos-ticket",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ lines, customer, priceList, order, invoiceDiscount, discountReason, shippingCost, notes }) => ({
        lines,
        customer,
        priceList,
        order,
        invoiceDiscount,
        discountReason,
        shippingCost,
        notes,
      }),
    },
  ),
);
