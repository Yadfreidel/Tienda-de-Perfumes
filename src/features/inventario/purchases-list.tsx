"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Loader2, Plus, Ship } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { BUSINESS_TIMEZONE } from "@/lib/format/datetime";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { createPurchaseOrder } from "./actions";
import { fetchLocalCurrency, fetchSuppliers, INV_PAGE } from "./queries";

export const PURCHASE_STATUS: Record<string, { label: string; variant: "default" | "secondary" | "outline" }> = {
  draft: { label: "Borrador", variant: "outline" },
  received: { label: "Recibida", variant: "default" },
  cancelled: { label: "Cancelada", variant: "secondary" },
};

export function todayInBusinessTz(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIMEZONE }).format(new Date());
}

async function fetchPurchases(status: string, page: number) {
  let q = getBrowserSupabase()
    .from("purchase_orders")
    .select(
      "id, code, status, order_date, container_number, currency_code, suppliers(name), purchase_items(quantity)",
      {
        count: "exact",
      },
    )
    .order("order_date", { ascending: false })
    .order("code", { ascending: false });
  if (status !== "all") q = q.eq("status", status);
  const from = (page - 1) * INV_PAGE;
  const { data, error, count } = await q.range(from, from + INV_PAGE - 1);
  if (error) throw error;
  return { rows: data, total: count ?? 0 };
}

function NewPurchaseDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { data: suppliers } = useQuery({ queryKey: ["suppliers", "active"], queryFn: () => fetchSuppliers(false) });
  const { data: local } = useQuery({ queryKey: ["local-currency"], queryFn: fetchLocalCurrency });
  const [supplierId, setSupplierId] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [rate, setRate] = useState("");
  const [container, setContainer] = useState("");
  const [date, setDate] = useState(todayInBusinessTz);
  const isLocal = currency === local?.currency;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nueva compra o contenedor</DialogTitle>
          <DialogDescription>Luego agregas los productos y los gastos (flete, aduana…).</DialogDescription>
        </DialogHeader>
        {suppliers?.length === 0 ? (
          <p className="text-sm">
            Primero crea un suplidor en{" "}
            <Link href="/inventario/suplidores" className="underline">
              Suplidores
            </Link>
            .
          </p>
        ) : (
          <form
            id="new-po"
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await createPurchaseOrder({
                  supplier_id: supplierId,
                  container_number: container,
                  order_date: date,
                  currency_code: currency,
                  exchange_rate: isLocal ? 1 : rate.replace(",", "."),
                  notes: "",
                });
                if (!r.ok || !r.data) {
                  toast.error(r.ok ? "No se pudo crear" : r.error);
                  return;
                }
                router.push(`/inventario/compras/${r.data.id}`);
              });
            }}
          >
            <div className="grid gap-1.5">
              <Label>Suplidor</Label>
              <Select
                value={supplierId}
                onValueChange={(v) => {
                  setSupplierId(v);
                  const s = suppliers?.find((x) => x.id === v);
                  if (s) setCurrency(s.currency_code);
                }}
              >
                <SelectTrigger className="h-11" aria-label="Suplidor">
                  <SelectValue placeholder="Elige el suplidor" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers?.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="po-date">Fecha</Label>
                <Input
                  id="po-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-11"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="po-container">N.º de contenedor</Label>
                <Input
                  id="po-container"
                  value={container}
                  onChange={(e) => setContainer(e.target.value)}
                  className="h-11"
                  placeholder="Opcional"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="po-currency">Moneda</Label>
                <Input
                  id="po-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase().slice(0, 3))}
                  className="h-11 uppercase"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="po-rate">
                  Tasa ({local?.currency ?? "DOP"} por 1 {currency})
                </Label>
                <Input
                  id="po-rate"
                  inputMode="decimal"
                  required={!isLocal}
                  disabled={isLocal}
                  value={isLocal ? "1" : rate}
                  onChange={(e) => setRate(e.target.value)}
                  className="h-11"
                  placeholder="Ej. 60.25"
                />
              </div>
            </div>
          </form>
        )}
        <DialogFooter>
          <Button variant="ghost" className="min-h-11" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="new-po" className="min-h-11" disabled={pending || !supplierId}>
            {pending && <Loader2 className="size-4 animate-spin" />} Crear y agregar productos
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PurchasesList() {
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["purchases", status, page],
    queryFn: () => fetchPurchases(status, page),
    placeholderData: keepPreviousData,
  });
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / INV_PAGE));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button className="min-h-11 gap-2" onClick={() => setCreating(true)}>
          <Plus className="size-4" /> Nueva compra
        </Button>
        <Select
          value={status}
          onValueChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="h-11 w-44" aria-label="Filtrar por estado">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            <SelectItem value="draft">Borradores</SelectItem>
            <SelectItem value="received">Recibidas</SelectItem>
            <SelectItem value="cancelled">Canceladas</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error && <p className="text-destructive">{(error as Error).message}</p>}
      {isLoading && <Skeleton className="h-48 rounded-xl" />}
      {data?.rows.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No hay compras.</p>
      )}

      <ul className="grid gap-2">
        {data?.rows.map((po) => {
          const units = po.purchase_items.reduce((s, i) => s + i.quantity, 0);
          const st = PURCHASE_STATUS[po.status] ?? PURCHASE_STATUS.draft;
          return (
            <li key={po.id}>
              <Link
                href={`/inventario/compras/${po.id}`}
                className="flex min-h-16 items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:bg-accent"
              >
                <Ship className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {po.code}
                    {po.container_number && <span className="text-muted-foreground"> · {po.container_number}</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {po.suppliers?.name} · {po.order_date} · {po.currency_code} · {units}{" "}
                    {units === 1 ? "unidad" : "unidades"}
                  </p>
                </div>
                <Badge variant={st.variant}>{st.label}</Badge>
              </Link>
            </li>
          );
        })}
      </ul>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" className="min-h-11" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            Página {page} de {pages}
          </span>
          <Button variant="outline" className="min-h-11" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Siguiente
          </Button>
        </div>
      )}
      {creating && <NewPurchaseDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
