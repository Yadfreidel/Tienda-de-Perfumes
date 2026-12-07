"use client";

import { useCart } from "@/features/carrito/store";
import { formatMoney } from "@/lib/format/money";
import { ORDER_ERRORS, type OrderRequest } from "./schema";

const storageKey = "limen7-azul-checkout";

function cartSnapshot() {
  return JSON.stringify(
    useCart
      .getState()
      .items.map(({ variantId, quantity }) => [variantId, quantity])
      .sort(),
  );
}

function attempt() {
  const saved = localStorage.getItem(storageKey);
  if (saved) return (JSON.parse(saved) as { id: string }).id;
  const id = crypto.randomUUID();
  localStorage.setItem(storageKey, JSON.stringify({ id, cart: cartSnapshot() }));
  return id;
}

export function finishAzulCheckout(id: string, paid: boolean) {
  const saved = localStorage.getItem(storageKey);
  if (!saved) return;
  const checkout = JSON.parse(saved) as { id: string; cart: string };
  if (checkout.id !== id) return;
  if (paid && checkout.cart === cartSnapshot()) useCart.getState().clear();
  localStorage.removeItem(storageKey);
}

export async function goToAzul(order: OrderRequest, amount: number, navigate: (href: string) => void) {
  const id = navigator.locks ? await navigator.locks.request(storageKey, attempt) : attempt();
  for (;;) {
    const response = await fetch("/api/azul", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order, id, amount }),
      cache: "no-store",
    });
    const result = (await response.json()) as {
      changed?: number;
      existing?: boolean;
      action?: string;
      fields?: Record<string, string>;
      error?: string;
    };
    if (result.changed !== undefined) {
      const updated = formatMoney(result.changed / 100, "RD$");
      if (!window.confirm(`El total actualizado es ${updated}. ¿Confirmas el pago con tarjeta?`)) {
        return `El total actualizado para el pago con tarjeta es ${updated}.`;
      }
      amount = result.changed;
      continue;
    }
    if (result.existing) {
      navigate(`/carrito/pago/${id}`);
      return null;
    }
    if (response.ok && result.action && result.fields) {
      const form = document.createElement("form");
      form.method = "post";
      form.action = result.action;
      for (const [name, value] of Object.entries(result.fields)) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value;
        form.append(input);
      }
      document.body.append(form);
      form.submit();
      form.remove();
      return null;
    }
    if (result.error === "payment_pending") return "Estamos verificando tu pago";
    if (result.error === "payment_unavailable") return "El pago con tarjeta no está disponible para este pedido.";
    return ORDER_ERRORS[result.error ?? "server_error"] ?? ORDER_ERRORS.server_error;
  }
}
