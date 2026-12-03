"use client";

/**
 * Calcula el estado abierto/cerrado en el navegador cada segundo, con la hora
 * de Santo Domingo (no la del teléfono), y pone la app en escala de grises
 * cuando está cerrada.
 */
import { createContext, use, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import type { HoursData } from "@/features/tienda/types";
import { getStoreStatus, type StoreStatus } from "./store-status";

/** Reloj compartido: un solo intervalo de 1 s para todos los suscriptores. */
let clockMs: number | null = null;
let clockTimer: number | undefined;
const clockListeners = new Set<() => void>();

function subscribeClock(cb: () => void) {
  clockListeners.add(cb);
  if (clockTimer === undefined) {
    clockTimer = window.setInterval(() => {
      clockMs = Date.now();
      clockListeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    clockListeners.delete(cb);
    if (clockListeners.size === 0) {
      window.clearInterval(clockTimer);
      clockTimer = undefined;
    }
  };
}

function getClock() {
  if (clockMs === null) clockMs = Date.now();
  return clockMs;
}

type Ctx = { status: StoreStatus | null; now: Date | null; hours: HoursData };

const StatusContext = createContext<Ctx | null>(null);

export function StoreStatusProvider({
  hours,
  children,
  grayscale = true,
}: {
  hours: HoursData;
  children: ReactNode;
  grayscale?: boolean;
}) {
  const ms = useSyncExternalStore(subscribeClock, getClock, () => null);
  const now = useMemo(() => (ms === null ? null : new Date(ms)), [ms]);

  const status = useMemo(
    () =>
      now
        ? getStoreStatus({
            now,
            weekly: hours.weekly,
            specialDays: hours.specialDays,
            override: hours.override,
            timeZone: hours.timeZone,
          })
        : null,
    [now, hours],
  );

  const closed = status ? !status.abierto : false;
  useEffect(() => {
    if (!grayscale) return;
    document.documentElement.classList.toggle("store-closed", closed);
    return () => document.documentElement.classList.remove("store-closed");
  }, [closed, grayscale]);

  return <StatusContext value={{ status, now, hours }}>{children}</StatusContext>;
}

export function useStoreStatus(): Ctx {
  const ctx = use(StatusContext);
  if (!ctx) throw new Error("useStoreStatus debe usarse dentro de StoreStatusProvider");
  return ctx;
}
