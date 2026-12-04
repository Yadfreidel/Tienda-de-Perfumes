"use client";

/**
 * Catálogo mayorista: cada frasco muestra su tabla de escalas. El precio por
 * unidad depende del TOTAL de unidades del pedido (puedes mezclar productos).
 */
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useHydrated } from "@/features/carrito/store";
import { toCartItem, variantLabel } from "@/features/tienda/variant";
import { formatMoney } from "@/lib/format/money";
import { tierPrice } from "@/lib/pricing";
import { cn } from "@/lib/utils";
import { wholesaleProgress, wholesaleUnits } from "./cart";
import type { WholesaleProduct } from "./data";
import { useWholesaleCart } from "./store";

export function WholesaleCatalog({
  products,
  currencySymbol,
  minQty,
}: {
  products: WholesaleProduct[];
  currencySymbol: string;
  minQty: number;
}) {
  const [q, setQ] = useState("");
  const hydrated = useHydrated();
  const items = useWholesaleCart((s) => s.items);
  const units = hydrated ? wholesaleUnits(items) : 0;
  const money = (v: number) => formatMoney(v, currencySymbol);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return products;
    return products.filter((p) => `${p.name} ${p.brand_name ?? ""}`.toLowerCase().includes(term));
  }, [products, q]);

  return (
    <div className="flex flex-col gap-4">
      <label className="relative block">
        <span className="sr-only">Buscar producto</span>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre o marca"
          className="min-h-11 pl-9"
        />
      </label>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
          No hay productos que coincidan.
        </p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {shown.map((p) => (
            <li key={p.id} className="flex gap-3 rounded-xl border bg-card p-3">
              <Link
                href={`/producto/${p.slug}`}
                className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-muted"
              >
                {p.image_url && <Image src={p.image_url} alt="" fill sizes="80px" className="object-cover" />}
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div>
                  <p className="truncate font-medium">{p.name}</p>
                  {p.brand_name && <p className="text-xs text-muted-foreground">{p.brand_name}</p>}
                </div>
                {p.variants.map((v) => (
                  <VariantRow
                    key={v.id}
                    product={p}
                    variantId={v.id}
                    units={units}
                    money={money}
                    label={variantLabel(v)}
                  />
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      <ProgressBar minQty={minQty} money={money} />
    </div>
  );
}

function VariantRow({
  product,
  variantId,
  units,
  money,
  label,
}: {
  product: WholesaleProduct;
  variantId: string;
  units: number;
  money: (v: number) => string;
  label: string;
}) {
  const v = product.variants.find((x) => x.id === variantId)!;
  const tiers = product.tiers[variantId] ?? [];
  const add = useWholesaleCart((s) => s.add);
  const inCart = useWholesaleCart((s) => s.items.find((i) => i.variantId === variantId)?.quantity ?? 0);
  const [qty, setQty] = useState(6);
  // Precio con lo que ya hay en el pedido más lo que se va a agregar.
  const preview = tierPrice(v.retail_price, tiers, units + (inCart ? 0 : qty), "wholesale");

  return (
    <div className="grid gap-2 rounded-lg border p-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{label}</span>
        <span className="text-xs text-muted-foreground line-through">{money(v.retail_price)}</span>
        <span className="font-medium tabular-nums">{money(preview)} c/u</span>
      </div>
      {tiers.length > 0 ? (
        <table className="w-full text-xs">
          <caption className="sr-only">Escalas de precio de {label}</caption>
          <thead className="text-muted-foreground">
            <tr>
              <th scope="col" className="text-left font-normal">
                Unidades del pedido
              </th>
              <th scope="col" className="text-right font-normal">
                Precio c/u
              </th>
            </tr>
          </thead>
          <tbody>
            {tiers.map((t) => {
              const active = units >= t.min_qty && (t.max_qty === null || units <= t.max_qty);
              return (
                <tr key={t.min_qty} className={cn(active && "font-semibold text-foreground")}>
                  <td>
                    {t.max_qty ? `${t.min_qty}–${t.max_qty}` : `${t.min_qty} o más`}
                    {active && (
                      <span className="ml-1 rounded bg-accent px-1.5 py-0.5 text-accent-foreground">Actual</span>
                    )}
                  </td>
                  <td className="text-right tabular-nums">{money(t.unit_price)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="text-xs text-muted-foreground">Sin escala mayorista: precio de detalle.</p>
      )}
      {!v.in_stock ? (
        <p className="text-xs text-muted-foreground">Agotado por ahora.</p>
      ) : (
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor={`qty-${variantId}`}>
            Cantidad de {product.name} {label}
          </label>
          <Input
            id={`qty-${variantId}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={999}
            value={qty}
            onChange={(e) => setQty(Math.max(1, Math.min(999, Number(e.target.value) || 1)))}
            className="h-11 w-20 tabular-nums"
          />
          <Button
            type="button"
            className="min-h-11 flex-1 gap-1"
            variant={inCart ? "secondary" : "default"}
            onClick={() => {
              add({
                ...toCartItem(product, v, qty),
                retailPrice: v.retail_price,
                tiers,
              });
              toast.success(`${qty} × ${product.name} ${label} agregado al pedido mayorista`);
            }}
          >
            {inCart ? <Check className="size-4" /> : <Plus className="size-4" />}
            {inCart ? `En el pedido (${inCart})` : "Agregar"}
          </Button>
        </div>
      )}
    </div>
  );
}

function ProgressBar({ minQty, money }: { minQty: number; money: (v: number) => string }) {
  const hydrated = useHydrated();
  const items = useWholesaleCart((s) => s.items);
  if (!hydrated || items.length === 0) return null;
  const p = wholesaleProgress(items, minQty);
  const subtotal = items.reduce(
    (sum, i) => sum + tierPrice(i.retailPrice, i.tiers, p.units, "wholesale") * i.quantity,
    0,
  );
  const pct = Math.min(100, Math.round((p.units / Math.max(p.minQty, 1)) * 100));

  return (
    <div
      className="sticky bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-20 mt-2 rounded-xl border bg-card/95 p-3 shadow-lg backdrop-blur lg:bottom-4"
      data-testid="wholesale-bar"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 text-sm">
          <p className="font-medium">
            {p.units} unidades · {money(subtotal)}
          </p>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {p.missingForMin > 0
              ? `Faltan ${p.missingForMin} para el mínimo de ${p.minQty}`
              : `Mínimo de ${p.minQty} unidades alcanzado`}
            {p.nextThreshold !== null &&
              ` · Faltan ${p.nextThreshold - p.units} para el siguiente tramo (${p.nextThreshold} unidades)`}
          </p>
        </div>
        <Button asChild className="min-h-11 shrink-0">
          <Link href="/mayoreo/pedido">Ver pedido</Link>
        </Button>
      </div>
      <div
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Avance hacia el mínimo"
        aria-valuemin={0}
        aria-valuemax={p.minQty}
        aria-valuenow={Math.min(p.units, p.minQty)}
      >
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
