"use client";

import { Clock } from "lucide-react";
import { formatDuration, formatTime12 } from "@/lib/format/datetime";
import { cn } from "@/lib/utils";
import { useStoreStatus } from "./status-provider";
import type { StoreStatus } from "./store-status";

/** Texto del estado: "Abierto ahora, cerramos a las 7:00 p.m." / "Cerrado. Abrimos en 2 h 35 min". */
export function statusText(status: StoreStatus, now: Date, timeZone: string): string {
  if (status.abierto) {
    if (status.proximoCierre) {
      return `Abierto ahora, cerramos a las ${formatTime12(status.proximoCierre, timeZone)}`;
    }
    return "Abierto ahora";
  }
  const label = status.diaEspecial ? ` por ${status.diaEspecial}` : "";
  if (status.proximaApertura) {
    return `Cerrado${label}. Abrimos en ${formatDuration(status.proximaApertura.getTime() - now.getTime())}`;
  }
  return status.motivo === "manual" ? "Cerrado temporalmente" : `Cerrado${label}`;
}

export function StatusBanner({ className }: { className?: string }) {
  const { status, now, hours } = useStoreStatus();
  if (!status || !now) {
    return <div className={cn("h-9 bg-secondary", className)} aria-hidden />;
  }
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="store-status"
      data-open={status.abierto}
      className={cn(
        "flex h-9 items-center justify-center gap-2 px-3 text-center text-xs font-medium sm:text-sm",
        status.abierto ? "bg-secondary text-secondary-foreground" : "bg-foreground text-background",
        className,
      )}
    >
      <span
        className={cn("size-2 shrink-0 rounded-full", status.abierto ? "animate-pulse bg-success" : "bg-destructive")}
        aria-hidden
      />
      <Clock className="size-3.5 shrink-0 opacity-70" aria-hidden />
      <span className="truncate tabular-nums">{statusText(status, now, hours.timeZone)}</span>
    </div>
  );
}
