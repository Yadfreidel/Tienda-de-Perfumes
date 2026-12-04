"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Price } from "@/components/product/price";
import { Button } from "@/components/ui/button";
import { AddToCartButton } from "@/features/carrito/add-to-cart-button";
import { WaitlistForm } from "@/features/inventario/waitlist-form";
import { clampQuantity } from "@/features/carrito/cart-math";
import { cn } from "@/lib/utils";
import type { CatalogProduct } from "./types";
import { defaultVariant, toCartItem, variantLabel } from "./variant";

export function VariantPicker({ product, currencySymbol }: { product: CatalogProduct; currencySymbol: string }) {
  const [variantId, setVariantId] = useState(defaultVariant(product)?.id);
  const [qty, setQty] = useState(1);
  const variant = product.variants.find((v) => v.id === variantId);
  const bottles = product.variants.filter((v) => v.kind === "bottle");
  const decants = product.variants.filter((v) => v.kind === "decant");

  const group = (title: string, list: typeof product.variants) =>
    list.length > 0 && (
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-semibold">{title}</legend>
        <div className="flex flex-wrap gap-2">
          {list.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setVariantId(v.id)}
              aria-pressed={v.id === variantId}
              className={cn(
                "flex min-h-11 min-w-24 flex-col items-center justify-center rounded-lg border px-4 py-2 text-sm transition-colors",
                v.id === variantId
                  ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary"
                  : "text-muted-foreground hover:border-primary/50",
                !v.in_stock && "border-dashed",
              )}
            >
              <span className={cn("font-medium", !v.in_stock && "line-through decoration-1")}>
                {variantLabel(v).replace("Decant ", "")}
              </span>
              {!v.in_stock && <span className="text-[0.7rem]">Agotado</span>}
            </button>
          ))}
        </div>
      </fieldset>
    );

  return (
    <section
      aria-label="Opciones de compra"
      className="flex min-w-0 flex-col gap-5 rounded-2xl border bg-card p-4 sm:p-6"
    >
      {variant && (
        <Price
          amount={variant.retail_price}
          compareAt={variant.compare_at_price}
          symbol={currencySymbol}
          className="text-3xl sm:text-4xl"
        />
      )}
      {group("Frasco", bottles)}
      {group("Decant (muestra)", decants)}
      {decants.length > 0 && (
        <p className="-mt-2 text-xs text-muted-foreground">
          Los decants se preparan del mismo frasco original: ideal para probar antes de comprar el frasco completo.
        </p>
      )}
      {variant && !variant.in_stock && (
        <WaitlistForm key={variant.id} variantId={variant.id} label={`${product.name} ${variantLabel(variant)}`} />
      )}
      {variant?.in_stock && (
        <div className="flex flex-wrap items-end gap-3 border-t pt-4">
          <div className="grid gap-2">
            <span id="purchase-quantity" className="text-sm font-semibold">
              Cantidad
            </span>
            <div className="flex items-center rounded-lg border" role="group" aria-labelledby="purchase-quantity">
              <Button
                variant="ghost"
                size="icon"
                className="size-12"
                onClick={() => setQty((q) => clampQuantity(q - 1))}
                aria-label="Restar uno"
              >
                <Minus className="size-4" />
              </Button>
              <span className="w-10 text-center tabular-nums" aria-live="polite">
                {qty}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-12"
                onClick={() => setQty((q) => clampQuantity(q + 1))}
                aria-label="Sumar uno"
              >
                <Plus className="size-4" />
              </Button>
            </div>
          </div>
          <AddToCartButton
            item={toCartItem(product, variant, qty)}
            size="lg"
            label="Agregar al carrito"
            className="min-h-12 grow text-base"
          />
        </div>
      )}
    </section>
  );
}
