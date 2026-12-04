"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ClipboardList, PackagePlus, ScanBarcode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { InventoryAlerts } from "@/features/inventario/inventory-alerts";
import { useOrdersRealtime } from "@/features/pedidos/panel-queries";
import { BUSINESS_TIMEZONE, formatDateTime, zonedParts, zonedTimeToUtc } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { can } from "@/lib/permissions/access";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { usePanel } from "./panel-providers";

function startOfTodayUtc(): string {
  const p = zonedParts(new Date(), BUSINESS_TIMEZONE);
  return zonedTimeToUtc(p.year, p.month, p.day, 0, 0).toISOString();
}

export function Dashboard() {
  const { access, currencySymbol } = usePanel();
  const canOrders = can(access, "gestionar_pedidos");
  useOrdersRealtime(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["dashboard"],
    enabled: canOrders,
    queryFn: async () => {
      const supabase = getBrowserSupabase();
      const since = startOfTodayUtc();
      const [today, pending, recent] = await Promise.all([
        supabase.from("orders").select("total, status").gte("created_at", since).neq("status", "cancelled"),
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "new"),
        supabase
          .from("orders")
          .select("id, number, customer_name, total, status, created_at")
          .order("created_at", { ascending: false })
          .limit(6),
      ]);
      if (today.error) throw today.error;
      if (pending.error) throw pending.error;
      if (recent.error) throw recent.error;
      return {
        todayCount: today.data.length,
        todayTotal: today.data.reduce((s, o) => s + Number(o.total), 0),
        pending: pending.count ?? 0,
        recent: recent.data ?? [],
      };
    },
  });

  const shortcuts = [
    { href: "/pedidos", label: "Ver pedidos", icon: ClipboardList, ok: canOrders },
    {
      href: "/inventario/productos/nuevo",
      label: "Nuevo producto",
      icon: PackagePlus,
      ok: can(access, "gestionar_productos"),
    },
    { href: "/pos", label: "Punto de venta", icon: ScanBarcode, ok: can(access, "usar_pos") },
  ].filter((s) => s.ok);

  return (
    <div className="flex flex-col gap-6">
      {shortcuts.length > 0 && (
        <nav aria-label="Acciones frecuentes" className="grid gap-3 sm:flex sm:flex-wrap">
          {shortcuts.map((s, index) => (
            <Button
              key={s.href}
              asChild
              variant={index === 0 ? "default" : "outline"}
              size="lg"
              className="min-h-11 justify-start"
            >
              <Link href={s.href}>
                <s.icon aria-hidden /> {s.label}
              </Link>
            </Button>
          ))}
        </nav>
      )}
      {canOrders && isError && (
        <p role="alert" className="text-destructive">
          No se pudo cargar el resumen de pedidos.
        </p>
      )}
      {canOrders && (
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { label: "Pedidos pendientes de revisar", value: data?.pending },
            { label: "Pedidos registrados hoy", value: data?.todayCount },
            {
              label: "Importe de pedidos de hoy",
              value: data ? formatMoney(data.todayTotal, currencySymbol) : undefined,
            },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">{k.label}</p>
              {isLoading ? (
                <Skeleton className="mt-2 h-8 w-20" />
              ) : (
                <p className="mt-1 text-2xl font-semibold tabular-nums">{k.value ?? "—"}</p>
              )}
              {k.label === "Importe de pedidos de hoy" && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Incluye pedidos pendientes de pago. Las ventas de caja se consultan en POS.
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      <InventoryAlerts />

      {canOrders && (
        <section className="rounded-xl border bg-card">
          <div className="flex items-center justify-between border-b p-4">
            <h2 className="font-heading text-lg tracking-wider">Últimos pedidos</h2>
            <Link
              href="/pedidos"
              className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              Ver todos <ArrowRight className="size-4" />
            </Link>
          </div>
          <ul className="divide-y">
            {isLoading && (
              <li className="p-4">
                <Skeleton className="h-10" />
              </li>
            )}
            {data?.recent.length === 0 && (
              <li className="p-6 text-center text-sm text-muted-foreground">Aún no hay pedidos.</li>
            )}
            {data?.recent.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 p-4 text-sm">
                <div>
                  <p className="font-medium">
                    {o.number} · {o.customer_name}
                  </p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(o.created_at)}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <OrderStatusBadge status={o.status} />
                  <span className="tabular-nums">{formatMoney(o.total, currencySymbol)}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
