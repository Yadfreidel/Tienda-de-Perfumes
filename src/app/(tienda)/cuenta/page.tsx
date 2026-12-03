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
  const [{ data: profile }, { data: orders }, settings, { data: customer }] = await Promise.all([
    supabase.from("profiles").select("full_name, phone, email").eq("id", access.userId!).maybeSingle(),
    supabase
      .from("orders")
      .select("id, number, status, total, created_at")
      .eq("user_id", access.userId!)
      .order("created_at", { ascending: false })
      .limit(20),
    getStoreSettings(),
    supabase
      .from("customers")
      .select("id, customer_type, credit_limit, credit_days")
      .eq("user_id", access.userId!)
      .order("created_at")
      .limit(1)
      .maybeSingle(),
  ]);
  const wholesale = access.roles.includes("wholesale");
  const { data: openInvoices } = customer
    ? await supabase
        .from("invoices")
        .select("id, code, created_at, due_date, total, balance")
        .eq("customer_id", customer.id)
        .neq("status", "voided")
        .gt("balance", 0)
        .order("due_date", { ascending: true, nullsFirst: true })
        .limit(50)
    : { data: [] };
  const owed = (openInvoices ?? []).reduce((s, i) => s + Number(i.balance), 0);
  const today = new Date().toISOString().slice(0, 10);
  const money = (v: number | string) => formatMoney(v, settings.currency_symbol);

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

      <section aria-labelledby="mayoreo" className="rounded-xl border bg-card p-5">
        <h2 id="mayoreo" className="mb-2 font-heading text-xl tracking-wider">
          Mayoreo
        </h2>
        {wholesale ? (
          <div className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p>
              Cuenta mayorista activa
              {customer?.credit_limit != null && Number(customer.credit_limit) > 0
                ? ` · crédito hasta ${money(customer.credit_limit)} a ${customer.credit_days} días`
                : ""}
              .
            </p>
            <Button asChild className="min-h-11">
              <Link href="/mayoreo">Catálogo mayorista</Link>
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground">¿Tienes un negocio? Compra al por mayor con precios por volumen.</p>
            <Button asChild variant="outline" className="min-h-11">
              <Link href="/mayoreo/solicitud">Solicitar cuenta mayorista</Link>
            </Button>
          </div>
        )}
      </section>

      {(openInvoices?.length ?? 0) > 0 && (
        <section aria-labelledby="estado-cuenta">
          <h2 id="estado-cuenta" className="mb-1 font-heading text-xl tracking-wider">
            Estado de cuenta
          </h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Saldo pendiente: <strong className="text-foreground tabular-nums">{money(owed)}</strong>
          </p>
          <ul className="grid gap-2">
            {openInvoices!.map((i) => {
              const late = i.due_date !== null && i.due_date < today;
              return (
                <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4">
                  <div>
                    <p className="font-medium">{i.code}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(i.created_at)}
                      {i.due_date && (
                        <span className={late ? "font-medium text-destructive" : undefined}>
                          {" "}
                          · {late ? "Vencida" : "Vence"} {i.due_date.split("-").reverse().join("/")}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="text-right text-sm tabular-nums">
                    <p className="font-medium">{money(i.balance)}</p>
                    <p className="text-xs text-muted-foreground">de {money(i.total)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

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
