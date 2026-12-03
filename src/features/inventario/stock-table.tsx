"use client";

import { Fragment, useState, useTransition } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, ClipboardCheck, MapPin, Search, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { usePanel } from "@/features/panel/panel-providers";
import { useDebounced } from "@/hooks/use-debounced";
import { can } from "@/lib/permissions/access";
import { formatDateTime } from "@/lib/format/datetime";
import { setLotLocation, setMinStock } from "./actions";
import { describeStock } from "./math";
import { fetchLots, fetchStock, INV_PAGE, type StockRow } from "./queries";
import { ADJUST_REASONS } from "./schemas";
import { AdjustDialog, CountDialog } from "./stock-dialogs";

const MOVE_LABELS: Record<string, string> = {
  purchase: "Compra",
  import: "Importación",
  sale: "Venta",
  return: "Devolución",
  adjustment: "Ajuste",
  import_revert: "Importación deshecha",
};

function LotsDetail({ row, canManage }: { row: StockRow; canManage: boolean }) {
  const queryClient = useQueryClient();
  const [pending, start] = useTransition();
  const { data, isLoading, error } = useQuery({
    queryKey: ["lots", row.variant_id],
    queryFn: () => fetchLots(row.variant_id),
  });
  if (isLoading) return <Skeleton className="h-24" />;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;

  return (
    <div className="grid gap-4 text-sm lg:grid-cols-2">
      <div>
        <h3 className="mb-2 font-medium">Lotes con existencia (salen del más viejo primero)</h3>
        {data?.lots.length === 0 && <p className="text-muted-foreground">Sin lotes.</p>}
        <ul className="divide-y rounded-lg border">
          {data?.lots.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-2">
              <span className="font-mono text-xs">{l.code}</span>
              <span>{describeStock(Number(l.remaining_ml), Number(l.size_ml))}</span>
              <span className="text-xs text-muted-foreground">{formatDateTime(l.received_at)}</span>
              {canManage ? (
                <form
                  className="ml-auto flex items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const value = String(new FormData(e.currentTarget).get("loc") ?? "");
                    start(async () => {
                      const r = await setLotLocation(l.id, value);
                      if (!r.ok) toast.error(r.error);
                      else {
                        toast.success("Ubicación guardada");
                        queryClient.invalidateQueries({ queryKey: ["stock"] });
                      }
                    });
                  }}
                >
                  <MapPin className="size-3.5 text-muted-foreground" />
                  <Input
                    name="loc"
                    defaultValue={l.location ?? ""}
                    placeholder="Ubicación"
                    aria-label={`Ubicación del lote ${l.code}`}
                    className="h-9 w-32"
                    disabled={pending}
                  />
                </form>
              ) : (
                l.location && <span className="ml-auto text-xs">{l.location}</span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 font-medium">Últimos movimientos</h3>
        <ul className="divide-y rounded-lg border">
          {data?.moves.length === 0 && <li className="p-2 text-muted-foreground">Sin movimientos.</li>}
          {data?.moves.map((m) => {
            const ml = Number(m.quantity_ml);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 p-2">
                <span className={ml < 0 ? "text-destructive" : "text-success"}>
                  {ml > 0 ? "+" : ""}
                  {ml} ml
                </span>
                <span>
                  {MOVE_LABELS[m.kind] ?? m.kind}
                  {m.reason && ` · ${ADJUST_REASONS[m.reason as keyof typeof ADJUST_REASONS] ?? m.reason}`}
                </span>
                <span className="text-xs text-muted-foreground">{m.stock_lots?.code}</span>
                <span className="ml-auto text-xs text-muted-foreground">{formatDateTime(m.created_at)}</span>
                {m.note && <span className="w-full text-xs text-muted-foreground">{m.note}</span>}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function MinStock({ row, canManage, onSaved }: { row: StockRow; canManage: boolean; onSaved: () => void }) {
  const [pending, start] = useTransition();
  if (!canManage) return <span>{row.min_stock}</span>;
  return (
    <Input
      type="number"
      min={0}
      defaultValue={row.min_stock}
      aria-label={`Stock mínimo de ${row.product_name} ${row.size_ml} ml`}
      className="h-9 w-20"
      disabled={pending}
      onBlur={(e) => {
        const v = Number(e.target.value);
        if (v === row.min_stock) return;
        start(async () => {
          const r = await setMinStock(row.variant_id, v);
          if (!r.ok) toast.error(r.error);
          else onSaved();
        });
      }}
    />
  );
}

export function StockTable() {
  const { access } = usePanel();
  const canManage = can(access, "gestionar_inventario");
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const search = useDebounced(text, 300);
  const [lowOnly, setLowOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<StockRow | null>(null);
  const [counting, setCounting] = useState<StockRow | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["stock", search, lowOnly, page],
    queryFn: () => fetchStock({ search, lowOnly, page }),
    placeholderData: keepPreviousData,
  });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["stock"] });
    queryClient.invalidateQueries({ queryKey: ["lots"] });
  };
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / INV_PAGE));

  const actions = (row: StockRow) =>
    canManage && (
      <div className="flex gap-1">
        <Button variant="outline" size="sm" className="min-h-10 gap-1" onClick={() => setAdjusting(row)}>
          <SlidersHorizontal className="size-4" /> Ajustar
        </Button>
        <Button variant="outline" size="sm" className="min-h-10 gap-1" onClick={() => setCounting(row)}>
          <ClipboardCheck className="size-4" /> Contar
        </Button>
      </div>
    );

  const toggle = (id: string) => setExpanded((e) => (e === id ? null : id));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative sm:w-96">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nombre, marca, código o código de barras"
            aria-label="Buscar existencias"
            className="h-11 pl-9"
          />
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <Checkbox
            checked={lowOnly}
            onCheckedChange={(v) => {
              setLowOnly(v === true);
              setPage(1);
            }}
          />
          Solo bajo el mínimo
        </label>
      </div>

      {error && <p className="text-destructive">{(error as Error).message}</p>}
      {isLoading && <Skeleton className="h-64 rounded-xl" />}
      {data?.rows.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
          {lowOnly ? "Nada bajo el mínimo." : "No hay frascos que coincidan."}
        </p>
      )}

      {/* Celular y tablet: tarjetas */}
      <ul className="grid gap-2 lg:hidden">
        {data?.rows.map((row) => (
          <li key={row.variant_id} className="rounded-xl border bg-card p-3" data-testid="stock-row">
            <button
              type="button"
              className="flex w-full items-start justify-between gap-2 text-left"
              onClick={() => toggle(row.variant_id)}
              aria-expanded={expanded === row.variant_id}
            >
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {row.product_name} · {row.size_ml} ml
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[row.brand_name, row.sku, row.locations?.join(", ")].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-lg font-semibold tabular-nums">{row.full_units}</p>
                {row.low_stock && (
                  <Badge variant="destructive" className="gap-1">
                    <AlertTriangle className="size-3" /> Mín. {row.min_stock}
                  </Badge>
                )}
              </div>
            </button>
            {row.open_ml > 0 && <p className="mt-1 text-xs text-muted-foreground">+ {row.open_ml} ml abierto</p>}
            <div className="mt-2 flex items-center justify-between gap-2">
              {actions(row)}
              <ChevronDown
                className={`size-4 text-muted-foreground transition-transform ${expanded === row.variant_id ? "rotate-180" : ""}`}
              />
            </div>
            {expanded === row.variant_id && (
              <div className="mt-3 border-t pt-3">
                <div className="mb-3 flex items-center gap-2 text-sm">
                  Stock mínimo: <MinStock row={row} canManage={canManage} onSaved={refresh} />
                </div>
                <LotsDetail row={row} canManage={canManage} />
              </div>
            )}
          </li>
        ))}
      </ul>

      {/* PC: tabla */}
      {data && data.rows.length > 0 && (
        <div className="hidden overflow-x-auto rounded-xl border lg:block">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-3 font-medium">Producto</th>
                <th className="p-3 font-medium">Código</th>
                <th className="p-3 text-right font-medium">Frascos</th>
                <th className="p-3 text-right font-medium">Abierto</th>
                <th className="p-3 font-medium">Mínimo</th>
                <th className="p-3 font-medium">Ubicación</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <Fragment key={row.variant_id}>
                  <tr className="border-t" data-testid="stock-row">
                    <td className="p-3">
                      <button
                        type="button"
                        className="flex items-center gap-2 text-left hover:underline"
                        onClick={() => toggle(row.variant_id)}
                        aria-expanded={expanded === row.variant_id}
                      >
                        <ChevronDown
                          className={`size-4 shrink-0 transition-transform ${expanded === row.variant_id ? "rotate-180" : ""}`}
                        />
                        <span>
                          {row.product_name} · {row.size_ml} ml
                          <span className="block text-xs text-muted-foreground">{row.brand_name}</span>
                        </span>
                      </button>
                    </td>
                    <td className="p-3 font-mono text-xs">{row.sku}</td>
                    <td className="p-3 text-right tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        {row.low_stock && (
                          <AlertTriangle className="size-4 text-destructive" aria-label="Bajo el mínimo" />
                        )}
                        {row.full_units}
                      </span>
                    </td>
                    <td className="p-3 text-right tabular-nums">{row.open_ml > 0 ? `${row.open_ml} ml` : "—"}</td>
                    <td className="p-3">
                      <MinStock row={row} canManage={canManage} onSaved={refresh} />
                    </td>
                    <td className="p-3 text-xs">{row.locations?.join(", ") ?? "—"}</td>
                    <td className="p-3 text-right">{actions(row)}</td>
                  </tr>
                  {expanded === row.variant_id && (
                    <tr className="bg-muted/20">
                      <td colSpan={7} className="p-3">
                        <LotsDetail row={row} canManage={canManage} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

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

      {adjusting && <AdjustDialog row={adjusting} onClose={() => setAdjusting(null)} onDone={refresh} />}
      {counting && <CountDialog row={counting} onClose={() => setCounting(null)} onDone={refresh} />}
    </div>
  );
}
