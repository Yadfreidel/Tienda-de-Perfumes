"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Loader2, PackageCheck, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Textarea } from "@/components/ui/textarea";
import { usePanel } from "@/features/panel/panel-providers";
import { formatDateTime } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { getBrowserSupabase } from "@/lib/supabase/client";
import {
  cancelPurchaseOrder,
  deletePurchaseCost,
  deletePurchaseItem,
  receivePurchaseOrder,
  savePurchaseCost,
  savePurchaseItem,
  setPurchaseNotes,
  updatePurchaseOrder,
} from "./actions";
import { BottleSearch } from "./bottle-search";
import { previewPurchase, suggestedPrice } from "./math";
import { PURCHASE_STATUS } from "./purchases-list";
import { fetchLocalCurrency } from "./queries";
import { COST_KINDS } from "./schemas";

async function fetchPurchase(id: string) {
  const supabase = getBrowserSupabase();
  const [po, items, costs, lots] = await Promise.all([
    supabase.from("purchase_orders").select("*, suppliers(name)").eq("id", id).maybeSingle(),
    supabase
      .from("purchase_items")
      .select("id, variant_id, quantity, supplier_unit_cost, location, product_variants(sku, size_ml, products(name))")
      .eq("purchase_order_id", id)
      .order("created_at"),
    supabase.from("purchase_costs").select("*").eq("purchase_order_id", id).order("created_at"),
    supabase.from("lot_costs").select("*").eq("purchase_order_id", id).order("product_name"),
  ]);
  for (const r of [po, items, costs, lots]) if (r.error) throw r.error;
  return { po: po.data, items: items.data ?? [], costs: costs.data ?? [], lots: lots.data ?? [] };
}

const money = (n: number, code: string) =>
  `${code} ${new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 }).format(n)}`;

export function PurchaseEditor({ id }: { id: string }) {
  const { currencySymbol } = usePanel();
  const queryClient = useQueryClient();
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["purchase", id], queryFn: () => fetchPurchase(id) });
  const { data: local } = useQuery({ queryKey: ["local-currency"], queryFn: fetchLocalCurrency });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["purchase", id] });
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, success?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error ?? "Error");
      else if (success) toast.success(success);
      await refresh();
    });

  const preview = useMemo(() => {
    if (!data?.po || !local) return null;
    return previewPurchase({
      currency: data.po.currency_code,
      localCurrency: local.currency,
      rate: Number(data.po.exchange_rate),
      items: data.items.map((i) => ({ quantity: i.quantity, supplierUnitCost: Number(i.supplier_unit_cost) })),
      costs: data.costs.map((c) => ({ amount: Number(c.amount), currency: c.currency_code })),
    });
  }, [data, local]);

  if (isLoading) return <Skeleton className="h-96 rounded-xl" />;
  if (error) return <p className="text-destructive">{(error as Error).message}</p>;
  if (!data?.po) return <p>No se encontró la compra (o no tienes permiso para verla).</p>;

  const { po, items, costs, lots } = data;
  const draft = po.status === "draft";
  const st = PURCHASE_STATUS[po.status] ?? PURCHASE_STATUS.draft;
  const localCode = local?.currency ?? "DOP";
  const alertPct = local?.alertPct ?? 10;
  const currencies = [...new Set([localCode, po.currency_code])];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" className="min-h-11 gap-1 px-2">
          <Link href="/inventario/compras">
            <ArrowLeft className="size-4" /> Compras
          </Link>
        </Button>
        <h1 className="font-heading text-2xl tracking-wider">{po.code}</h1>
        <Badge variant={st.variant}>{st.label}</Badge>
        {po.received_at && (
          <span className="text-sm text-muted-foreground">Recibida {formatDateTime(po.received_at)}</span>
        )}
      </div>

      {/* Encabezado */}
      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 font-heading text-lg">Datos de la compra</h2>
        {draft ? (
          <form
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              run(
                () =>
                  updatePurchaseOrder(id, {
                    supplier_id: po.supplier_id,
                    container_number: String(f.get("container") ?? ""),
                    order_date: String(f.get("date") ?? ""),
                    currency_code: String(f.get("currency") ?? ""),
                    exchange_rate: String(f.get("rate") ?? "").replace(",", "."),
                    notes: po.notes ?? "",
                  }),
                "Compra actualizada",
              );
            }}
          >
            <div className="grid gap-1.5">
              <Label>Suplidor</Label>
              <p className="flex h-11 items-center">{po.suppliers?.name}</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="h-date">Fecha</Label>
              <Input id="h-date" name="date" type="date" defaultValue={po.order_date} className="h-11" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="h-container">N.º de contenedor</Label>
              <Input id="h-container" name="container" defaultValue={po.container_number ?? ""} className="h-11" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="h-currency">Moneda</Label>
                <Input id="h-currency" name="currency" defaultValue={po.currency_code} className="h-11 uppercase" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="h-rate">Tasa</Label>
                <Input
                  id="h-rate"
                  name="rate"
                  inputMode="decimal"
                  defaultValue={String(po.exchange_rate)}
                  className="h-11"
                />
              </div>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <Button type="submit" variant="outline" className="min-h-11" disabled={pending}>
                Guardar datos
              </Button>
            </div>
          </form>
        ) : (
          <dl className="grid gap-2 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Suplidor</dt>
              <dd>{po.suppliers?.name}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Fecha</dt>
              <dd>{po.order_date}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Contenedor</dt>
              <dd>{po.container_number ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Moneda y tasa</dt>
              <dd>
                {po.currency_code} · {Number(po.exchange_rate)}
              </dd>
            </div>
          </dl>
        )}
      </section>

      {/* Productos */}
      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 font-heading text-lg">Productos</h2>
        {draft && (
          <div className="mb-4">
            <BottleSearch
              placeholder="Agregar perfume: nombre, marca o código"
              onSelect={(b) =>
                run(
                  () =>
                    savePurchaseItem({
                      purchase_order_id: id,
                      variant_id: b.variant_id,
                      quantity: 1,
                      supplier_unit_cost: 0,
                      location: "",
                    }),
                  `${b.product_name} agregado`,
                )
              }
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Solo frascos. Los decants descuentan del frasco madre. ¿No aparece? Créalo en{" "}
              <Link className="underline" href="/inventario/productos/nuevo">
                Productos
              </Link>
              .
            </p>
          </div>
        )}
        {items.length === 0 && <p className="text-sm text-muted-foreground">Sin productos todavía.</p>}
        <ul className="grid gap-2">
          {items.map((it, idx) => (
            <li key={it.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {it.product_variants?.products?.name} · {Number(it.product_variants?.size_ml)} ml
                </p>
                <p className="text-xs text-muted-foreground">{it.product_variants?.sku}</p>
              </div>
              {draft ? (
                <form
                  className="flex flex-wrap items-end gap-2"
                  onBlur={(e) => {
                    const form = e.currentTarget;
                    if (form.contains(e.relatedTarget as Node)) return;
                    const f = new FormData(form);
                    const qty = Number(f.get("qty"));
                    const cost = String(f.get("cost") ?? "").replace(",", ".");
                    const loc = String(f.get("loc") ?? "");
                    if (
                      qty === it.quantity &&
                      Number(cost) === Number(it.supplier_unit_cost) &&
                      loc === (it.location ?? "")
                    )
                      return;
                    run(() =>
                      savePurchaseItem({
                        id: it.id,
                        purchase_order_id: id,
                        variant_id: it.variant_id,
                        quantity: qty,
                        supplier_unit_cost: cost,
                        location: loc,
                      }),
                    );
                  }}
                  onSubmit={(e) => e.preventDefault()}
                >
                  <div className="grid gap-1">
                    <Label htmlFor={`qty-${it.id}`} className="text-xs">
                      Cantidad
                    </Label>
                    <Input
                      id={`qty-${it.id}`}
                      name="qty"
                      type="number"
                      min={1}
                      defaultValue={it.quantity}
                      className="h-10 w-20"
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor={`cost-${it.id}`} className="text-xs">
                      Precio suplidor ({po.currency_code})
                    </Label>
                    <Input
                      id={`cost-${it.id}`}
                      name="cost"
                      inputMode="decimal"
                      defaultValue={String(it.supplier_unit_cost)}
                      className="h-10 w-28"
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor={`loc-${it.id}`} className="text-xs">
                      Ubicación
                    </Label>
                    <Input id={`loc-${it.id}`} name="loc" defaultValue={it.location ?? ""} className="h-10 w-28" />
                  </div>
                  <div className="grid gap-1 text-right">
                    <span className="text-xs text-muted-foreground">Costo real c/u</span>
                    <span className="h-10 content-center text-sm font-medium tabular-nums">
                      {preview ? formatMoney(preview.unitCosts[idx], currencySymbol) : "—"}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-10"
                    aria-label={`Quitar ${it.product_variants?.products?.name}`}
                    onClick={() => run(() => deletePurchaseItem(it.id), "Línea quitada")}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </form>
              ) : (
                <p className="text-sm tabular-nums">
                  {it.quantity} × {money(Number(it.supplier_unit_cost), po.currency_code)}
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* Gastos */}
      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-1 font-heading text-lg">Gastos del contenedor</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Se reparten en partes iguales entre todas las unidades de la compra.
        </p>
        <ul className="mb-3 divide-y">
          {costs.map((c) => (
            <li key={c.id} className="flex min-h-11 items-center gap-3 text-sm">
              <span className="flex-1">
                {COST_KINDS[c.kind as keyof typeof COST_KINDS] ?? c.kind}
                {c.description && <span className="text-muted-foreground"> · {c.description}</span>}
              </span>
              <span className="tabular-nums">{money(Number(c.amount), c.currency_code)}</span>
              {draft && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-10"
                  aria-label="Quitar gasto"
                  onClick={() => run(() => deletePurchaseCost(c.id), "Gasto quitado")}
                >
                  <X className="size-4" />
                </Button>
              )}
            </li>
          ))}
          {costs.length === 0 && <li className="py-2 text-sm text-muted-foreground">Sin gastos.</li>}
        </ul>
        {draft && <CostForm id={id} currencies={currencies} disabled={pending} onSaved={refresh} />}
      </section>

      {/* Resumen */}
      {preview && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 font-heading text-lg">Resumen</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Unidades</dt>
              <dd className="text-lg font-semibold tabular-nums">{preview.totalUnits}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Gastos ({localCode})</dt>
              <dd className="text-lg font-semibold tabular-nums">{formatMoney(preview.extraTotal, currencySymbol)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Gasto por unidad</dt>
              <dd className="text-lg font-semibold tabular-nums">
                {formatMoney(preview.extraPerUnit, currencySymbol)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Total puesto en tienda</dt>
              <dd className="text-lg font-semibold tabular-nums">{formatMoney(preview.grandTotal, currencySymbol)}</dd>
            </div>
          </dl>
          {preview.invalidCostCurrency && (
            <p className="mt-3 text-sm text-destructive">
              Hay gastos en otra moneda: use {localCode} o {po.currency_code}.
            </p>
          )}
          {draft && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                className="min-h-11 gap-2"
                disabled={pending || items.length === 0 || preview.invalidCostCurrency}
                onClick={() => setConfirming(true)}
              >
                <PackageCheck className="size-4" /> Recibir mercancía
              </Button>
              <Button
                variant="outline"
                className="min-h-11"
                disabled={pending}
                onClick={() => {
                  if (window.confirm("¿Cancelar esta compra? No se podrá recibir después.")) {
                    run(() => cancelPurchaseOrder(id), "Compra cancelada");
                  }
                }}
              >
                Cancelar compra
              </Button>
            </div>
          )}
        </section>
      )}

      {/* Lotes creados y alertas de costo */}
      {po.status === "received" && lots.length > 0 && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 font-heading text-lg">Lotes creados</h2>
          <ul className="grid gap-2">
            {lots.map((l) => {
              const change = l.change_pct == null ? null : Number(l.change_pct);
              const alert = change != null && change > alertPct;
              return (
                <li key={l.lot_id} className="rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-xs">{l.code}</span>
                    <span className="font-medium">
                      {l.product_name} · {Number(l.size_ml)} ml
                    </span>
                    <span className="ml-auto tabular-nums">
                      {Number(l.units)} × {formatMoney(Number(l.unit_cost), currencySymbol)}
                    </span>
                    {change != null && (
                      <Badge variant={alert ? "destructive" : "secondary"}>
                        {change > 0 ? "+" : ""}
                        {change}% vs. compra anterior
                      </Badge>
                    )}
                  </div>
                  {alert && l.previous_unit_cost != null && l.retail_price != null && (
                    <Alert variant="destructive" className="mt-2">
                      <AlertTriangle className="size-4" />
                      <AlertTitle>El costo subió más de {alertPct}%</AlertTitle>
                      <AlertDescription>
                        Para mantener el margen anterior, el precio sugerido es{" "}
                        <strong>
                          {formatMoney(
                            suggestedPrice(Number(l.retail_price), Number(l.previous_unit_cost), Number(l.unit_cost)),
                            currencySymbol,
                          )}
                        </strong>{" "}
                        (hoy {formatMoney(Number(l.retail_price), currencySymbol)}).
                      </AlertDescription>
                    </Alert>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="rounded-xl border bg-card p-4">
        <Label htmlFor="po-notes" className="mb-2 block font-heading text-lg">
          Notas
        </Label>
        <Textarea
          id="po-notes"
          defaultValue={po.notes ?? ""}
          maxLength={1000}
          onBlur={(e) => {
            if (e.target.value !== (po.notes ?? "")) run(() => setPurchaseNotes(id, e.target.value), "Notas guardadas");
          }}
        />
      </section>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Recibir la mercancía?</DialogTitle>
            <DialogDescription>
              Se crearán {items.length} lotes con {preview?.totalUnits ?? 0} unidades y su costo real. Después ya no se
              podrán cambiar cantidades, precios ni gastos de esta compra.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" className="min-h-11" onClick={() => setConfirming(false)}>
              Revisar
            </Button>
            <Button
              className="min-h-11"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await receivePurchaseOrder(id);
                  if (!r.ok) {
                    toast.error(r.error);
                    return;
                  }
                  toast.success(`Mercancía recibida: ${r.data?.lots} lotes, ${r.data?.units} unidades`);
                  setConfirming(false);
                  await refresh();
                  queryClient.invalidateQueries({ queryKey: ["stock"] });
                })
              }
            >
              {pending && <Loader2 className="size-4 animate-spin" />} Sí, recibir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CostForm({
  id,
  currencies,
  disabled,
  onSaved,
}: {
  id: string;
  currencies: string[];
  disabled: boolean;
  onSaved: () => void;
}) {
  const [kind, setKind] = useState<keyof typeof COST_KINDS>("flete");
  const [currency, setCurrency] = useState(currencies[0]);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-2 sm:grid-cols-[10rem_1fr_8rem_6rem_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        start(async () => {
          const r = await savePurchaseCost({
            purchase_order_id: id,
            kind,
            description: String(f.get("desc") ?? ""),
            amount: String(f.get("amount") ?? "").replace(",", "."),
            currency_code: currency,
          });
          if (!r.ok) {
            toast.error(r.error);
            return;
          }
          form.reset();
          onSaved();
        });
      }}
    >
      <div className="grid gap-1">
        <Label className="text-xs">Tipo</Label>
        <Select value={kind} onValueChange={(v) => setKind(v as keyof typeof COST_KINDS)}>
          <SelectTrigger className="h-11" aria-label="Tipo de gasto">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(COST_KINDS).map(([k, label]) => (
              <SelectItem key={k} value={k}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1">
        <Label htmlFor="cost-desc" className="text-xs">
          Descripción
        </Label>
        <Input id="cost-desc" name="desc" className="h-11" placeholder="Opcional" />
      </div>
      <div className="grid gap-1">
        <Label htmlFor="cost-amount" className="text-xs">
          Monto
        </Label>
        <Input id="cost-amount" name="amount" inputMode="decimal" required className="h-11" />
      </div>
      <div className="grid gap-1">
        <Label className="text-xs">Moneda</Label>
        <Select value={currency} onValueChange={setCurrency}>
          <SelectTrigger className="h-11" aria-label="Moneda del gasto">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {currencies.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button type="submit" variant="outline" className="min-h-11" disabled={disabled || pending}>
        Agregar gasto
      </Button>
    </form>
  );
}
