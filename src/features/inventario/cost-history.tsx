"use client";

import { useMemo, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, TrendingDown, TrendingUp, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { usePanel } from "@/features/panel/panel-providers";
import { formatMoney } from "@/lib/format/money";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { setCostAlertPct } from "./actions";
import { BottleSearch } from "./bottle-search";
import { CostChart } from "./cost-chart";
import { marginPct, suggestedPrice } from "./math";
import { fetchLocalCurrency, type BottleOption } from "./queries";

type Lot = {
  lot_id: string;
  code: string;
  variant_id: string;
  sku: string;
  product_name: string;
  size_ml: number;
  retail_price: number;
  supplier_name: string | null;
  purchase_order_code: string | null;
  received_at: string;
  units: number;
  unit_cost: number;
  supplier_unit_cost: number | null;
  currency_code: string;
  previous_unit_cost: number | null;
  change_pct: number | null;
};

const num = (v: unknown) => (v == null ? null : Number(v));

async function fetchCostData() {
  const supabase = getBrowserSupabase();
  const [lots, values] = await Promise.all([
    supabase.from("lot_costs").select("*").order("received_at", { ascending: false }).limit(2000),
    supabase.from("variant_costs").select("stock_value_cost, stock_value_retail"),
  ]);
  if (lots.error) throw lots.error;
  if (values.error) throw values.error;
  const rows: Lot[] = lots.data.map((l) => ({
    lot_id: l.lot_id!,
    code: l.code!,
    variant_id: l.variant_id!,
    sku: l.sku!,
    product_name: l.product_name!,
    size_ml: Number(l.size_ml),
    retail_price: Number(l.retail_price),
    supplier_name: l.supplier_name,
    purchase_order_code: l.purchase_order_code,
    received_at: l.received_at!,
    units: Number(l.units),
    unit_cost: Number(l.unit_cost),
    supplier_unit_cost: num(l.supplier_unit_cost),
    currency_code: l.currency_code ?? "DOP",
    previous_unit_cost: num(l.previous_unit_cost),
    change_pct: num(l.change_pct),
  }));
  const totals = values.data.reduce(
    (s, v) => ({
      cost: s.cost + Number(v.stock_value_cost ?? 0),
      retail: s.retail + Number(v.stock_value_retail ?? 0),
    }),
    { cost: 0, retail: 0 },
  );
  return { lots: rows, totals };
}

const dateLabel = (iso: string) =>
  new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeZone: "America/Santo_Domingo" }).format(new Date(iso));

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Change({ pct, alertPct }: { pct: number | null; alertPct: number }) {
  if (pct == null) return <span className="text-muted-foreground">Primera compra</span>;
  const Icon = pct > 0 ? TrendingUp : pct < 0 ? TrendingDown : null;
  return (
    <span className={`inline-flex items-center gap-1 ${pct > alertPct ? "text-destructive" : ""}`}>
      {Icon && <Icon className="size-4" aria-hidden />}
      {pct > 0 ? "+" : ""}
      {pct}%{pct === 0 && " (igual)"}
    </span>
  );
}

export function CostHistory() {
  const { currencySymbol } = usePanel();
  const queryClient = useQueryClient();
  const fmt = (n: number) => formatMoney(n, currencySymbol);
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(null);
  const [pending, start] = useTransition();
  const { data, isLoading, error } = useQuery({ queryKey: ["cost-history"], queryFn: fetchCostData });
  const { data: local } = useQuery({ queryKey: ["local-currency"], queryFn: fetchLocalCurrency });
  const alertPct = local?.alertPct ?? 10;

  // Última compra de cada frasco que subió más que el umbral.
  const alerts = useMemo(() => {
    const latest = new Map<string, Lot>();
    for (const l of data?.lots ?? []) if (!latest.has(l.variant_id)) latest.set(l.variant_id, l);
    return [...latest.values()]
      .filter((l) => l.change_pct != null && l.change_pct > alertPct)
      .sort((a, b) => (b.change_pct ?? 0) - (a.change_pct ?? 0));
  }, [data, alertPct]);

  const history = useMemo(
    () =>
      selected
        ? (data?.lots ?? [])
            .filter((l) => l.variant_id === selected.id)
            .sort((a, b) => a.received_at.localeCompare(b.received_at))
        : [],
    [data, selected],
  );

  const bySupplier = useMemo(() => {
    const m = new Map<string, { units: number; total: number; last: Lot }>();
    for (const l of history) {
      const k = l.supplier_name ?? "Sin suplidor";
      const cur = m.get(k) ?? { units: 0, total: 0, last: l };
      m.set(k, { units: cur.units + l.units, total: cur.total + l.units * l.unit_cost, last: l });
    }
    return [...m.entries()].map(([name, v]) => ({
      name,
      avg: v.total / v.units,
      last: v.last.unit_cost,
      units: v.units,
    }));
  }, [history]);

  if (isLoading) return <Skeleton className="h-96 rounded-xl" />;
  if (error) return <p className="text-destructive">{(error as Error).message}</p>;
  const weighted =
    history.length > 0
      ? history.reduce((s, l) => s + l.units * l.unit_cost, 0) / history.reduce((s, l) => s + l.units, 0)
      : null;
  const current = history[history.length - 1];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label="Inventario al costo" value={fmt(data?.totals.cost ?? 0)} hint="Costo real de cada lote (PEPS)" />
        <Tile label="Inventario a precio de venta" value={fmt(data?.totals.retail ?? 0)} hint="Precio detalle actual" />
        <Tile
          label="Ganancia potencial"
          value={fmt((data?.totals.retail ?? 0) - (data?.totals.cost ?? 0))}
          hint={
            data && data.totals.retail > 0
              ? `Margen ${marginPct(data.totals.retail, data.totals.cost)}% si se vende todo al detalle`
              : undefined
          }
        />
      </div>

      <section className="rounded-xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 className="flex items-center gap-2 font-heading text-lg">
            <AlertTriangle className="size-5 text-destructive" aria-hidden /> Alertas de costo
          </h2>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const v = Number(new FormData(e.currentTarget).get("pct"));
              start(async () => {
                const r = await setCostAlertPct(v);
                if (!r.ok) toast.error(r.error);
                else {
                  toast.success("Umbral guardado");
                  queryClient.invalidateQueries({ queryKey: ["local-currency"] });
                }
              });
            }}
          >
            <div className="grid gap-1">
              <Label htmlFor="alert-pct" className="text-xs">
                Avisar si el costo sube más de (%)
              </Label>
              <Input
                id="alert-pct"
                name="pct"
                type="number"
                min={0}
                step="0.5"
                key={alertPct}
                defaultValue={alertPct}
                className="h-11 w-28"
              />
            </div>
            <Button type="submit" variant="outline" className="min-h-11" disabled={pending}>
              Guardar
            </Button>
          </form>
        </div>
        {alerts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ningún perfume subió más de {alertPct}% en su última compra.</p>
        ) : (
          <ul className="divide-y">
            {alerts.map((l) => (
              <li key={l.lot_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                <button
                  type="button"
                  className="min-h-11 text-left font-medium underline-offset-4 hover:underline"
                  onClick={() => setSelected({ id: l.variant_id, name: `${l.product_name} · ${l.size_ml} ml` })}
                >
                  {l.product_name} · {l.size_ml} ml
                </button>
                <Badge variant="destructive">+{l.change_pct}%</Badge>
                <span className="text-muted-foreground">
                  {fmt(l.previous_unit_cost ?? 0)} → {fmt(l.unit_cost)}
                </span>
                <span className="sm:ml-auto">
                  Precio {fmt(l.retail_price)} · sugerido{" "}
                  <strong>{fmt(suggestedPrice(l.retail_price, l.previous_unit_cost ?? 0, l.unit_cost))}</strong>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 font-heading text-lg">Historial por perfume</h2>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="sm:w-96">
            <BottleSearch
              onSelect={(b: BottleOption) =>
                setSelected({ id: b.variant_id, name: `${b.product_name} · ${b.size_ml} ml` })
              }
            />
          </div>
          {selected && (
            <Badge variant="secondary" className="h-9 gap-1 self-start px-3 text-sm sm:self-auto">
              {selected.name}
              <button type="button" aria-label="Quitar selección" onClick={() => setSelected(null)}>
                <X className="size-4" />
              </button>
            </Badge>
          )}
        </div>

        {selected && history.length === 0 && (
          <p className="mt-4 text-sm text-muted-foreground">Este perfume aún no tiene compras registradas.</p>
        )}

        {selected && history.length > 0 && current && (
          <div className="mt-4 flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <Tile label="Último costo" value={fmt(current.unit_cost)} />
              <Tile
                label="Promedio ponderado"
                value={fmt(Math.round((weighted ?? 0) * 100) / 100)}
                hint="Lectura secundaria"
              />
              <Tile label="Precio detalle" value={fmt(current.retail_price)} />
              <Tile
                label="Margen con último costo"
                value={`${marginPct(current.retail_price, current.unit_cost) ?? "—"}%`}
              />
            </div>
            <div className="rounded-lg border p-2">
              <p className="px-2 pt-1 text-sm text-muted-foreground">Costo real por frasco en cada compra</p>
              <CostChart
                format={fmt}
                points={history.map((l) => ({
                  id: l.lot_id,
                  date: l.received_at,
                  cost: l.unit_cost,
                  label: dateLabel(l.received_at),
                  detail: [l.supplier_name, l.purchase_order_code ?? "Importación"].filter(Boolean).join(" · "),
                }))}
              />
            </div>

            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[640px] text-sm">
                <caption className="sr-only">Compras de {selected.name}</caption>
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="p-2 font-medium">Fecha</th>
                    <th className="p-2 font-medium">Suplidor</th>
                    <th className="p-2 font-medium">Compra / lote</th>
                    <th className="p-2 text-right font-medium">Unidades</th>
                    <th className="p-2 text-right font-medium">Precio suplidor</th>
                    <th className="p-2 text-right font-medium">Costo real</th>
                    <th className="p-2 text-right font-medium">Variación</th>
                  </tr>
                </thead>
                <tbody>
                  {[...history].reverse().map((l) => (
                    <tr key={l.lot_id} className="border-t">
                      <td className="p-2">{dateLabel(l.received_at)}</td>
                      <td className="p-2">{l.supplier_name ?? "—"}</td>
                      <td className="p-2 font-mono text-xs">
                        {l.purchase_order_code ?? "Importación"} · {l.code}
                      </td>
                      <td className="p-2 text-right tabular-nums">{l.units}</td>
                      <td className="p-2 text-right tabular-nums">
                        {l.supplier_unit_cost == null ? "—" : `${l.currency_code} ${l.supplier_unit_cost}`}
                      </td>
                      <td className="p-2 text-right tabular-nums">{fmt(l.unit_cost)}</td>
                      <td className="p-2 text-right tabular-nums">
                        <Change pct={l.change_pct} alertPct={alertPct} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {bySupplier.length > 0 && (
              <div>
                <h3 className="mb-2 font-medium">Comparar suplidores</h3>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {bySupplier
                    .sort((a, b) => a.avg - b.avg)
                    .map((s, i) => (
                      <li key={s.name} className="rounded-lg border p-3 text-sm">
                        <p className="font-medium">
                          {s.name} {i === 0 && bySupplier.length > 1 && <Badge className="ml-1">Más barato</Badge>}
                        </p>
                        <p className="text-muted-foreground">
                          Promedio {fmt(Math.round(s.avg * 100) / 100)} · último {fmt(s.last)} · {s.units} unidades
                        </p>
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
