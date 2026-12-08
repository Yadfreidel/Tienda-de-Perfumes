"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ClipboardList, PackagePlus, ScanBarcode, Store } from "lucide-react";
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
      const [today, pending, recent, pickups] = await Promise.all([
        supabase.from("orders").select("total, status").gte("created_at", since).neq("status", "cancelled"),
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "new"),
        supabase
          .from("orders")
          .select("id, number, customer_name, total, status, created_at")
          .order("created_at", { ascending: false })
          .limit(6),
        supabase
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("delivery_method", "pickup")
          .eq("status", "ready"),
      ]);
      if (today.error) throw today.error;
      if (pending.error) throw pending.error;
      if (recent.error) throw recent.error;
      return {
        todayCount: today.data.length,
        todayTotal: today.data.reduce((s, o) => s + Number(o.total), 0),
        pending: pending.count ?? 0,
        recent: recent.data ?? [],
        readyPickups: pickups.error ? null : (pickups.count ?? 0),
      };
    },
  });

  const canAttention = canOrders || can(access, "gestionar_inventario") || can(access, "usar_pos");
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
    <div className="space-y-6">
      <header className="flex flex-col gap-4 border-b pb-5 xl:flex-row xl:items-center xl:justify-between">
        <h1 className="text-3xl font-semibold sm:text-4xl">Resumen del día</h1>
        {shortcuts.length > 0 && (
          <nav aria-label="Acciones frecuentes" className="grid gap-2 sm:flex sm:flex-wrap">
            {shortcuts.map(({ href, label, icon: Icon }) => (
              <Button
                key={href}
                asChild
                variant={href === "/pedidos" ? "default" : "outline"}
                size="lg"
                className="min-h-11 justify-start px-4"
              >
                <Link href={href}>
                  <Icon aria-hidden /> {label}
                </Link>
              </Button>
            ))}
          </nav>
        )}
      </header>

      {canOrders && isError && (
        <p role="alert" className="rounded-xl border border-destructive/35 bg-destructive/10 p-4 text-sm">
          No se pudo cargar el resumen de pedidos.
        </p>
      )}

      {canAttention && (
        <section aria-labelledby="dashboard-attention" className="rounded-xl border bg-card p-4 sm:p-5">
          <h2 id="dashboard-attention" className="mb-3 text-lg font-semibold">
            Requiere atención
          </h2>
          <div className="grid gap-2 md:grid-cols-2">
            {canOrders && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <ClipboardList
                    className={data?.pending ? "size-5 text-warning" : "size-5 text-muted-foreground"}
                    aria-hidden
                  />
                  <div>
                    <p className="text-sm font-medium">Pedidos pendientes de revisar</p>
                    {isLoading ? (
                      <Skeleton className="mt-1 h-5 w-10" role="status" aria-label="Cargando pedidos pendientes" />
                    ) : (
                      <p className="text-lg font-semibold tabular-nums">{data?.pending ?? "—"}</p>
                    )}
                  </div>
                </div>
                <Button asChild variant="outline" className="min-h-11">
                  <Link href="/pedidos">Revisar pedidos</Link>
                </Button>
              </div>
            )}
            <InventoryAlerts />
            {!!data?.readyPickups && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Store className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <div>
                    <p className="text-sm font-medium">Retiros pendientes</p>
                    <p className="text-sm text-muted-foreground">
                      <strong className="text-foreground tabular-nums">{data.readyPickups}</strong> listos para retirar
                      en tienda
                    </p>
                  </div>
                </div>
                <Button asChild variant="outline" className="min-h-11">
                  <Link href="/pedidos">Ver pedidos para retiro</Link>
                </Button>
              </div>
            )}
          </div>
        </section>
      )}

      {canOrders && (
        <>
          <dl className="grid gap-3 sm:grid-cols-2">
            {[
              { label: "Pedidos registrados hoy", value: data?.todayCount },
              {
                label: "Importe de pedidos de hoy",
                value: data ? formatMoney(data.todayTotal, currencySymbol) : undefined,
                note: "Incluye pedidos pendientes de pago. Las ventas de caja se consultan en POS.",
              },
            ].map(({ label, value, note }) => (
              <div key={label} className="rounded-xl border bg-card p-4 sm:p-5">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-3xl font-semibold tabular-nums">
                  {isLoading ? (
                    <Skeleton className="h-9 w-24" role="status" aria-label="Cargando métrica" />
                  ) : (
                    (value ?? "—")
                  )}
                </dd>
                {note && <dd className="mt-1 text-xs text-muted-foreground">{note}</dd>}
              </div>
            ))}
          </dl>

          <section aria-labelledby="dashboard-recent" className="rounded-xl border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-x-3 border-b px-4 py-2 sm:px-5">
              <h2 id="dashboard-recent" className="text-lg font-semibold">
                Últimos pedidos
              </h2>
              <Link
                href="/pedidos"
                className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
              >
                Ver todos <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
            {isLoading && <Skeleton className="m-4 h-16" role="status" aria-label="Cargando últimos pedidos" />}
            {isError && !data && (
              <p className="p-4 text-sm text-muted-foreground">No se pudieron cargar los últimos pedidos.</p>
            )}
            {data?.recent.length === 0 && (
              <p className="p-6 text-center text-sm text-muted-foreground">Aún no hay pedidos.</p>
            )}
            {!!data?.recent.length && (
              <ul className="divide-y">
                {data.recent.map((order) => (
                  <li
                    key={order.id}
                    className="grid min-w-0 gap-2 p-4 text-sm sm:grid-cols-[minmax(0,1fr)_9rem_minmax(0,1fr)] sm:items-center sm:px-5"
                  >
                    <div className="min-w-0 wrap-anywhere">
                      <p className="font-semibold tabular-nums">{order.number}</p>
                      <p className="text-muted-foreground">{order.customer_name}</p>
                    </div>
                    <OrderStatusBadge
                      status={order.status}
                      className={order.status === "new" ? undefined : "border-border bg-muted text-muted-foreground"}
                    />
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-muted-foreground sm:justify-end sm:text-right">
                      <time dateTime={order.created_at} className="text-xs">
                        {formatDateTime(order.created_at)}
                      </time>
                      <span className="tabular-nums">{formatMoney(order.total, currencySymbol)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
