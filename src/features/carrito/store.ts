"use client";

/**
 * Carrito guardado en el dispositivo (localStorage). Solo identifica variantes y
 * cantidades; el precio que vale es el que calcula la base al crear el pedido.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useSyncExternalStore } from "react";
import { addItem, setQuantity, type CartItem } from "./cart-math";

type CartState = {
  items: CartItem[];
  open: boolean;
  confirmation: string | null;
  add: (item: CartItem) => void;
  setQty: (variantId: string, qty: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
  setOpen: (open: boolean, confirmation?: string) => void;
  /** Actualiza precio/nombre si cambiaron en el catálogo. */
  refresh: (updates: Pick<CartItem, "variantId" | "unitPrice" | "name">[]) => void;
};

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      open: false,
      confirmation: null,
      add: (item) => set((s) => ({ items: addItem(s.items, item) })),
      setQty: (variantId, qty) => set((s) => ({ items: setQuantity(s.items, variantId, qty) })),
      remove: (variantId) => set((s) => ({ items: setQuantity(s.items, variantId, 0) })),
      clear: () => set({ items: [] }),
      setOpen: (open, confirmation) => set({ open, confirmation: confirmation ?? null }),
      refresh: (updates) =>
        set((s) => ({
          items: s.items.map((i) => {
            const u = updates.find((x) => x.variantId === i.variantId);
            return u ? { ...i, unitPrice: u.unitPrice, name: u.name } : i;
          }),
        })),
    }),
    {
      name: "limen7-carrito",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ items: s.items }),
    },
  ),
);

/** true después de montar en el navegador (evita diferencias con el HTML del servidor). */
const noopSubscribe = () => () => {};
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
