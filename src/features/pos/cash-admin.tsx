"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { usePanel } from "@/features/panel/panel-providers";
import { formatDateTime } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { closeCashSession } from "./actions";
import { fetchSessionReport, fetchSessions, POS_PAGE, type SessionReport } from "./queries";

const num = (v: string) => {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/** Resumen de una caja: lo que entró por cada método y el efectivo que debe haber. */
export function SessionSummary({ r, currencySymbol }: { r: SessionReport; currencySymbol: string }) {
  const money = (v: number | null) => formatMoney(v ?? 0, currencySymbol);
  const tiles: [string, string, string?][] = [
    ["Fondo inicial", money(r.opening_amount)],
    ["Efectivo cobrado", money(r.cash)],
    ["Devoluciones en efectivo", r.refunds_cash > 0 ? `-${money(r.refunds_cash)}` : money(0)],
    ["Efectivo esperado", money(r.expected_cash), "font-semibold"],
    ["Tarjeta", money(r.card)],
    ["Transferencia", money(r.transfer)],
    ["Ventas", `${r.sales_count} · ${money(r.sales_total)}`],
    ["Quedó a crédito", money(r.credit_total)],
    ["Descuentos", money(r.discounts)],
    ["Anuladas", String(r.voided_count)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {tiles.map(([label, value, cls]) => (
        <div key={label} className="rounded-xl border bg-card p-3">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className={cn("mt-1 text-base tabular-nums", cls)}>{value}</dd>
        </div>
      ))}
      {r.status === "closed" && (
        <>
          <div className="rounded-xl border bg-card p-3">
            <dt className="text-xs text-muted-foreground">Contado</dt>
            <dd className="mt-1 text-base tabular-nums">{money(r.counted_cash)}</dd>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <dt className="text-xs text-muted-foreground">Diferencia</dt>
            <dd className="mt-1 text-base font-semibold tabular-nums">
              {Number(r.difference) === 0
                ? "Cuadrada"
                : `${Number(r.difference) > 0 ? "Sobran " : "Faltan "}${money(Math.abs(Number(r.difference)))}`}
            </dd>
          </div>
        </>
      )}
    </dl>
  );
}

export function CashAdmin() {
  const { currencySymbol } = usePanel();
  const queryClient = useQueryClient();
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [pending, start] = useTransition();
  const [closed, setClosed] = useState<SessionReport | null>(null);
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<string | null>(null);

  const current = useQuery({ queryKey: ["pos-session"], queryFn: () => fetchSessionReport() });
  const history = useQuery({ queryKey: ["cash-sessions", page], queryFn: () => fetchSessions(page) });
  const money = (v: number) => formatMoney(v, currencySymbol);

  const r = current.data;
  const diff = r ? num(counted) - Number(r.expected_cash) : 0;

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg">Mi caja</h2>
        {current.isLoading && <Skeleton className="h-40 rounded-xl" />}
        {current.error && <p className="text-destructive">{(current.error as Error).message}</p>}
        {!current.isLoading && !r && !closed && (
          <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
            No tienes una caja abierta.{" "}
            <Link href="/pos" className="underline">
              Abrir caja en el punto de venta
            </Link>
          </div>
        )}
        {closed && (
          <div className="flex flex-col gap-3 rounded-xl border p-4">
            <p className="font-medium">Caja {closed.code} cerrada</p>
            <SessionSummary r={closed} currencySymbol={currencySymbol} />
          </div>
        )}
        {r && (
          <>
            <p className="text-sm text-muted-foreground">
              {r.code} · abierta {formatDateTime(r.opened_at)}
            </p>
            <SessionSummary r={r} currencySymbol={currencySymbol} />
            <form
              className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!counted.trim()) {
                  toast.error("Indica el efectivo contado");
                  return;
                }
                if (!window.confirm(`¿Cerrar la caja ${r.code}? Ya no se podrá facturar con ella.`)) return;
                start(async () => {
                  const res = await closeCashSession({ counted_cash: num(counted), notes });
                  if (!res.ok) {
                    toast.error(res.error);
                    return;
                  }
                  setClosed(res.data as unknown as SessionReport);
                  setCounted("");
                  setNotes("");
                  toast.success("Caja cerrada");
                  await queryClient.invalidateQueries({ queryKey: ["pos-session"] });
                  await queryClient.invalidateQueries({ queryKey: ["cash-sessions"] });
                });
              }}
            >
              <h3 className="font-medium sm:col-span-2">Cierre de caja</h3>
              <div className="grid gap-1.5">
                <Label htmlFor="counted">Efectivo contado ({currencySymbol})</Label>
                <Input
                  id="counted"
                  value={counted}
                  onChange={(e) => setCounted(e.target.value)}
                  inputMode="decimal"
                  className="h-12 text-lg tabular-nums"
                />
                {counted.trim() !== "" && (
                  <p className={cn("text-sm", diff !== 0 && "font-medium text-destructive")}>
                    {diff === 0
                      ? "Cuadra con lo esperado"
                      : `${diff > 0 ? "Sobran" : "Faltan"} ${money(Math.abs(diff))}`}
                  </p>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="close-notes">Nota</Label>
                <Textarea id="close-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
              </div>
              <Button type="submit" size="lg" className="min-h-12 sm:col-span-2 sm:justify-self-end" disabled={pending}>
                {pending && <Loader2 className="size-4 animate-spin" />} Cerrar caja
              </Button>
            </form>
          </>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg">Historial de cajas</h2>
        {history.isLoading && <Skeleton className="h-40 rounded-xl" />}
        {history.error && <p className="text-destructive">{(history.error as Error).message}</p>}
        <ul className="grid gap-2">
          {history.data?.rows.map((s) => {
            const who = s.profiles as { full_name: string | null; email: string | null } | null;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setViewing(s.id)}
                  className="flex min-h-14 w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-card p-3 text-left text-sm hover:bg-accent"
                >
                  <span className="font-medium">{s.code}</span>
                  <Badge variant={s.status === "open" ? "default" : "outline"}>
                    {s.status === "open" ? "Abierta" : "Cerrada"}
                  </Badge>
                  <span className="text-muted-foreground">{who?.full_name ?? who?.email ?? ""}</span>
                  <span className="text-muted-foreground">{formatDateTime(s.opened_at)}</span>
                  {s.status === "closed" && (
                    <span className="ml-auto tabular-nums">
                      {Number(s.difference) === 0
                        ? "Cuadrada"
                        : `${Number(s.difference) > 0 ? "Sobran" : "Faltan"} ${money(Math.abs(Number(s.difference)))}`}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {history.data && history.data.total > POS_PAGE && (
          <div className="flex justify-between">
            <Button variant="outline" className="min-h-11" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Anterior
            </Button>
            <Button
              variant="outline"
              className="min-h-11"
              disabled={page * POS_PAGE >= history.data.total}
              onClick={() => setPage((p) => p + 1)}
            >
              Siguiente
            </Button>
          </div>
        )}
      </section>

      {viewing && <SessionDialog id={viewing} currencySymbol={currencySymbol} onClose={() => setViewing(null)} />}
    </div>
  );
}

function SessionDialog({ id, currencySymbol, onClose }: { id: string; currencySymbol: string; onClose: () => void }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["cash-session", id],
    queryFn: () => fetchSessionReport(id),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Caja {data?.code ?? ""}</DialogTitle>
        </DialogHeader>
        {isLoading && <Skeleton className="h-40" />}
        {error && <p className="text-destructive">{(error as Error).message}</p>}
        {data && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              {data.opened_by_name} · {formatDateTime(data.opened_at)}
              {data.closed_at ? ` → ${formatDateTime(data.closed_at)}` : ""}
            </p>
            <SessionSummary r={data} currencySymbol={currencySymbol} />
            {data.notes && <p className="rounded-md bg-muted p-2 text-sm">{data.notes}</p>}
            <Button asChild variant="outline" className="min-h-11 self-start">
              <Link href={`/pos/facturas?caja=${data.id}`}>Ver facturas de esta caja</Link>
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
