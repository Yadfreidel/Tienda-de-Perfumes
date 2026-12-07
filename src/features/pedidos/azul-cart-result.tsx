"use client";

import { useEffect } from "react";
import { useHydrated } from "@/features/carrito/store";
import { finishAzulCheckout } from "./azul-checkout";

export function AzulCartResult({ id, paid }: { id: string; paid: boolean }) {
  const hydrated = useHydrated();
  useEffect(() => {
    if (hydrated) finishAzulCheckout(id, paid);
  }, [hydrated, id, paid]);
  return null;
}
