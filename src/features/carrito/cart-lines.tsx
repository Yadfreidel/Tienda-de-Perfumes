"use client";

import Link from "next/link";
import { Minus, Plus, Trash2 } from "lucide-react";
import { ProductImage } from "@/components/product/product-image";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format/money";
import { lineTotal, MAX_QTY_PER_LINE, type CartItem } from "./cart-math";
import { useCart } from "./store";

type LinesSource = {
  items: CartItem[];
  setQty: (variantId: string, qty: number) => void;
  remove: (variantId: string) => void;
};

/** Líneas del carrito. Sin `source`, usa el carrito de detalle. */
export function CartLines({
  currencySymbol,
  onNavigate,
  source,
}: {
  currencySymbol: string;
  onNavigate?: (href: string) => void;
  source?: LinesSource;
}) {
  const retailItems = useCart((s) => s.items);
  const retailSetQty = useCart((s) => s.setQty);
  const retailRemove = useCart((s) => s.remove);
  const items = source?.items ?? retailItems;
  const setQty = source?.setQty ?? retailSetQty;
  const remove = source?.remove ?? retailRemove;

  return (
    <ul className="divide-y" aria-label="Productos en el carrito">
      {items.map((item) => (
        <li key={item.variantId} className="flex gap-3 py-3" data-testid="cart-line">
          <Link
            href={`/producto/${item.productSlug}`}
            onNavigate={onNavigate ? () => onNavigate(`/producto/${item.productSlug}`) : undefined}
            className="w-16 shrink-0 overflow-hidden rounded-lg sm:w-20"
          >
            <ProductImage src={item.imageUrl} alt={item.name} sizes="80px" />
          </Link>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{item.name}</p>
                <p className="text-xs text-muted-foreground">
                  {item.variantLabel} · {formatMoney(item.unitPrice, currencySymbol)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0 text-muted-foreground"
                onClick={() => remove(item.variantId)}
                aria-label={`Quitar ${item.name}`}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            <div
              className={
                source ? "flex items-center justify-between gap-2" : "flex flex-wrap items-center justify-between gap-2"
              }
            >
              <div className="flex items-center rounded-lg border" role="group" aria-label="Cantidad">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  onClick={() => setQty(item.variantId, item.quantity - 1)}
                  aria-label="Restar uno"
                >
                  <Minus className="size-4" />
                </Button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_QTY_PER_LINE}
                  value={item.quantity}
                  onChange={(e) => setQty(item.variantId, Number(e.target.value) || 1)}
                  className="w-10 [appearance:textfield] bg-transparent text-center text-sm tabular-nums focus:outline-none [&::-webkit-inner-spin-button]:appearance-none"
                  aria-label={`Cantidad de ${item.name}`}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  onClick={() => setQty(item.variantId, item.quantity + 1)}
                  aria-label="Sumar uno"
                >
                  <Plus className="size-4" />
                </Button>
              </div>
              <span className="text-sm font-semibold tabular-nums">{formatMoney(lineTotal(item), currencySymbol)}</span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
