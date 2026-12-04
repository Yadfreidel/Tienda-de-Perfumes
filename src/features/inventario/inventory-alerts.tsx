"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Bell } from "lucide-react";
import { usePanel } from "@/features/panel/panel-providers";
import { can } from "@/lib/permissions/access";
import { getBrowserSupabase } from "@/lib/supabase/client";

/** Avisos del inventario en el inicio del panel: reposición y lista de espera. */
export function InventoryAlerts() {
  const { access } = usePanel();
  const canStock = can(access, "gestionar_inventario") || can(access, "usar_pos");
  const canWait = can(access, "gestionar_inventario") || can(access, "gestionar_pedidos");
  const { data } = useQuery({
    queryKey: ["inventory-alerts"],
    enabled: canStock || canWait,
    queryFn: async () => {
      const supabase = getBrowserSupabase();
      const [low, wait] = await Promise.all([
        canStock
          ? supabase
              .from("inventory_levels")
              .select("variant_id", { count: "exact", head: true })
              .eq("active", true)
              .eq("low_stock", true)
          : null,
        canWait ? supabase.from("waitlist").select("id", { count: "exact", head: true }).is("notified_at", null) : null,
      ]);
      return { low: low?.count ?? 0, wait: wait?.count ?? 0 };
    },
  });
  if (!data || (data.low === 0 && data.wait === 0)) return null;

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {data.low > 0 && (
        <Link
          href="/inventario/existencias"
          className="flex min-h-16 items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 hover:bg-destructive/15"
        >
          <AlertTriangle className="size-5 text-destructive" aria-hidden />
          <span>
            <strong>{data.low}</strong> {data.low === 1 ? "frasco está" : "frascos están"} en o bajo el stock mínimo
            <span className="block text-sm underline underline-offset-4">Ver existencias</span>
          </span>
        </Link>
      )}
      {data.wait > 0 && (
        <Link
          href="/inventario/lista-espera"
          className="flex min-h-16 items-center gap-3 rounded-xl border bg-card p-4 hover:bg-accent"
        >
          <Bell className="size-5" aria-hidden />
          <span>
            <strong>{data.wait}</strong> {data.wait === 1 ? "cliente espera" : "clientes esperan"} un producto agotado
          </span>
        </Link>
      )}
    </div>
  );
}
