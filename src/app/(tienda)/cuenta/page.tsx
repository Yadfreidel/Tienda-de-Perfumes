import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LayoutDashboard, LogOut } from "lucide-react";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { signOut } from "@/features/auth/actions";
import { getStoreSettings } from "@/features/tienda/data";
import { formatDateTime } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { isStaff, ROLE_LABELS } from "@/lib/permissions/access";
import { requireUser } from "@/lib/permissions/server";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Mi cuenta", robots: { index: false } };

async function Account() {
  const access = await requireUser("/cuenta");
  const supabase = await getServerSupabase();
  const [{ data: profile }, { data: orders }, settings] = await Promise.all([
    supabase.from("profiles").select("full_name, phone, email").eq("id", access.userId!).maybeSingle(),
    supabase
      .from("orders")
      .select("id, number, status, total, created_at")
      .eq("user_id", access.userId!)
      .order("created_at", { ascending: false })
      .limit(20),
    getStoreSettings(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-lg font-medium">{profile?.full_name ?? access.email}</p>
          <p className="text-sm text-muted-foreground">{profile?.email}</p>
          <p className="mt-1 text-xs text-muted-foreground">{access.roles.map((r) => ROLE_LABELS[r]).join(" · ")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isStaff(access) && (
            <Button asChild className="min-h-11 gap-2">
              <Link href="/panel">
                <LayoutDashboard className="size-4" /> Ir al panel
              </Link>
            </Button>
          )}
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/cuenta/clave">Cambiar contraseña</Link>
          </Button>
          <form action={signOut}>
            <Button type="submit" variant="ghost" className="min-h-11 gap-2">
              <LogOut className="size-4" /> Salir
            </Button>
          </form>
        </div>
      </section>

      <section aria-labelledby="mis-pedidos">
        <h2 id="mis-pedidos" className="mb-3 font-heading text-xl tracking-wider">
          Mis pedidos
        </h2>
        {!orders?.length ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
            Aún no tienes pedidos con esta cuenta.
          </p>
        ) : (
          <ul className="grid gap-2">
            {orders.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4">
                <div>
                  <p className="font-medium">{o.number}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(o.created_at)}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <OrderStatusBadge status={o.status} />
                  <span className="text-sm tabular-nums">{formatMoney(o.total, settings.currency_symbol)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function AccountPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-6 font-heading text-3xl tracking-wider">Mi cuenta</h1>
      <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
        <Account />
      </Suspense>
    </div>
  );
}
