"use client";

/** Carrito mayorista, aparte del de detalle, guardado en el dispositivo. */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { addWholesale, setWholesaleQty, type WholesaleItem } from "./cart";

type State = {
  items: WholesaleItem[];
  add: (item: WholesaleItem) => void;
  setQty: (variantId: string, qty: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
};

export const useWholesaleCart = create<State>()(
  persist(
    (set) => ({
      items: [],
      add: (item) => set((s) => ({ items: addWholesale(s.items, item) })),
      setQty: (variantId, qty) => set((s) => ({ items: setWholesaleQty(s.items, variantId, qty) })),
      remove: (variantId) => set((s) => ({ items: setWholesaleQty(s.items, variantId, 0) })),
      clear: () => set({ items: [] }),
    }),
    {
      name: "limen7-carrito-mayoreo",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ items: s.items }),
    },
  ),
);
