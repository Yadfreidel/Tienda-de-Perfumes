"use client";

/* eslint-disable @next/next/no-img-element -- miniaturas pequeñas del catálogo */
import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Droplet, Plus, ScanBarcode, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebounced } from "@/hooks/use-debounced";
import { formatMoney } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { posSearch, type PosProduct } from "./queries";
import type { SaleUnit } from "./ticket-math";

export type ProductSearchHandle = { focus: () => void };

type Props = { currencySymbol: string; onAdd: (p: PosProduct, unit: SaleUnit) => void };

/**
 * Busca por nombre, marca, SKU o código de barras. Un lector de códigos escribe
 * el código y pulsa Enter: si hay coincidencia exacta se agrega de inmediato.
 */
export const ProductSearch = forwardRef<ProductSearchHandle, Props>(function ProductSearch(
  { currencySymbol, onAdd },
  ref,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const debounced = useDebounced(q.trim(), 250);
  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }));

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["pos-search", debounced],
    queryFn: () => posSearch(debounced),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  async function onEnter() {
    const term = q.trim();
    if (!term) return;
    try {
      const hits = await posSearch(term, 5);
      const exact = hits.find((h) => h.exact);
      const pick = exact ?? (hits.length === 1 ? hits[0] : null);
      if (pick) {
        add(pick, "unit");
        setQ("");
      } else if (hits.length === 0) {
        toast.error(`No se encontró "${term}"`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  function add(p: PosProduct, unit: SaleUnit) {
    if (Number(p.available) <= 0) {
      toast.error(`${p.product_name} está agotado`);
      return;
    }
    onAdd(p, unit);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void onEnter();
            } else if (e.key === "Escape") setQ("");
          }}
          placeholder="Buscar o escanear código (F2)"
          aria-label="Buscar producto o escanear código de barras"
          className="h-12 pr-10 pl-9 text-base"
          autoComplete="off"
          inputMode="search"
        />
        <ScanBarcode
          className={cn(
            "pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-muted-foreground",
            isFetching && "animate-pulse",
          )}
        />
      </div>

      {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
      {isLoading && (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      )}
      {data?.length === 0 && (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">Sin resultados.</p>
      )}
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {data?.map((p) => {
          const out = Number(p.available) <= 0;
          return (
            <li key={p.variant_id} className={cn("flex gap-2 rounded-xl border bg-card p-2", out && "opacity-60")}>
              <button
                type="button"
                disabled={out}
                onClick={() => add(p, "unit")}
                className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-not-allowed"
                aria-label={`Agregar ${p.product_name} ${p.kind === "decant" ? "decant " : ""}${Number(p.size_ml)} ml`}
              >
                {p.image_url ? (
                  <img src={p.image_url} alt="" className="size-12 shrink-0 rounded-md object-cover" loading="lazy" />
                ) : (
                  <span className="grid size-12 shrink-0 place-items-center rounded-md bg-muted text-xs text-muted-foreground">
                    {Number(p.size_ml)} ml
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-1 text-sm font-medium">{p.product_name}</span>
                  <span className="line-clamp-1 text-xs text-muted-foreground">
                    {p.kind === "decant" ? "Decant " : ""}
                    {Number(p.size_ml)} ml{p.brand_name ? ` · ${p.brand_name}` : ""}
                  </span>
                  <span className="mt-0.5 flex items-center gap-2">
                    <span className="text-sm font-semibold tabular-nums">
                      {formatMoney(p.retail_price, currencySymbol)}
                    </span>
                    {out ? (
                      <Badge variant="outline">Agotado</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground tabular-nums">{Number(p.available)} disp.</span>
                    )}
                  </span>
                </span>
                <Plus className="size-4 shrink-0 text-muted-foreground" />
              </button>
              {p.kind === "bottle" && !out && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 self-center"
                  onClick={() => add(p, "ml")}
                  aria-label={`Vender ml sueltos de ${p.product_name}`}
                  title="Vender por ml"
                >
                  <Droplet className="size-4" />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
});
