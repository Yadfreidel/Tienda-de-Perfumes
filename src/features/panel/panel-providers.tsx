"use client";

import { createContext, use, type ReactNode } from "react";
import type { Access } from "@/lib/permissions/access";

type PanelCtx = { access: Access; currencySymbol: string };
const Ctx = createContext<PanelCtx | null>(null);

/** Acceso del usuario y moneda, disponibles en todo el panel. */
export function PanelProviders({ access, currencySymbol, children }: PanelCtx & { children: ReactNode }) {
  return <Ctx value={{ access, currencySymbol }}>{children}</Ctx>;
}

export function usePanel(): PanelCtx {
  const v = use(Ctx);
  if (!v) throw new Error("usePanel fuera del panel");
  return v;
}
