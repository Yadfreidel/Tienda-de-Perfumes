"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Bell, Boxes } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePanel } from "@/features/panel/panel-providers";
import { can } from "@/lib/permissions/access";
import { getBrowserSupabase } from "@/lib/supabase/client";

/** Avisos del inventario en el inicio del panel: reposición y lista de espera. */
export function InventoryAlerts() {
  const { access } = usePanel();
  const canStock = can(access, "gestionar_inventario") || can(access, "usar_pos");
  const canWait = can(access, "gestionar_inventario") || can(access, "gestionar_pedidos");
  const stock = useQuery({
    queryKey: ["inventory-alerts", "low-stock"],
    enabled: canStock,
    queryFn: async () => {
      const { count, error } = await getBrowserSupabase()
        .from("inventory_levels")
        .select("variant_id", { count: "exact", head: true })
        .eq("active", true)
        .eq("low_stock", true);
      if (error) throw error;
      return count ?? 0;
    },
  });
  const waitlist = useQuery({
    queryKey: ["inventory-alerts", "waitlist"],
    enabled: canWait,
    queryFn: async () => {
      const { count, error } = await getBrowserSupabase()
        .from("waitlist")
        .select("id", { count: "exact", head: true })
        .is("notified_at", null);
      if (error) throw error;
      return count ?? 0;
    },
  });

  const low = stock.data ?? 0;
  const waiting = waitlist.data ?? 0;
  return (
    <>
      {canStock && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3">
          <div className="flex min-w-0 items-center gap-3">
            {low > 0 ? (
              <AlertTriangle className="size-5 shrink-0 text-warning" aria-hidden />
            ) : (
              <Boxes className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <div>
              <p className="text-sm font-medium">Stock mínimo</p>
              {stock.isLoading ? (
                <Skeleton className="mt-1 h-5 w-24" role="status" aria-label="Cargando alerta de existencias" />
              ) : stock.isError && stock.data === undefined ? (
                <p role="alert" className="text-sm text-muted-foreground">
                  No se pudo consultar el stock mínimo.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  <strong className="text-foreground tabular-nums">{low}</strong> {low === 1 ? "frasco" : "frascos"} en
                  o bajo el mínimo
                </p>
              )}
            </div>
          </div>
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/inventario/existencias">Ver existencias</Link>
          </Button>
        </div>
      )}
      {waiting > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3">
          <div className="flex min-w-0 items-center gap-3">
            <Bell className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <div>
              <p className="text-sm font-medium">Lista de espera</p>
              <p className="text-sm text-muted-foreground">
                <strong className="text-foreground tabular-nums">{waiting}</strong>{" "}
                {waiting === 1 ? "cliente espera" : "clientes esperan"} un producto agotado
              </p>
            </div>
          </div>
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/inventario/lista-espera">Ver lista de espera</Link>
          </Button>
        </div>
      )}
    </>
  );
}
