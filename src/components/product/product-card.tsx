import Link from "next/link";
import { AddToCartButton } from "@/features/carrito/add-to-cart-button";
import { defaultVariant, isLowStock, toCartItem, variantLabel } from "@/features/tienda/variant";
import type { CatalogProduct } from "@/features/tienda/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Price } from "./price";
import { ProductImage } from "./product-image";

export function ProductCard({
  product,
  currencySymbol,
  priority = false,
  catalog = false,
}: {
  product: CatalogProduct;
  currencySymbol: string;
  priority?: boolean;
  catalog?: boolean;
}) {
  const variant = defaultVariant(product);
  const notes = [...product.notes_top, ...product.notes_heart].slice(0, 3);
  const soldOut = !product.in_stock;
  const onSale = variant?.compare_at_price != null && variant.compare_at_price > variant.retail_price;

  return (
    <article
      className="group relative flex flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary/40"
      data-testid="product-card"
    >
      <Link href={`/producto/${product.slug}`} className="flex flex-1 flex-col focus-visible:outline-none">
        <span className="absolute inset-0 z-0" aria-hidden />
        <div className="relative">
          <ProductImage
            src={product.image_url}
            alt={product.name}
            brand={product.brand_name}
            priority={priority}
            className={cn(
              !catalog && "transition-transform duration-500 group-hover:scale-[1.03]",
              soldOut && "opacity-60 grayscale",
            )}
          />
          <div className="absolute top-2 left-2 flex flex-col gap-1">
            {soldOut && (
              <Badge variant="secondary" className="backdrop-blur" data-testid="sold-out">
                Agotado
              </Badge>
            )}
            {variant?.in_stock &&
              (isLowStock(variant) ? (
                <Badge className="border-warning/40 bg-warning/15 text-warning">Casi agotado</Badge>
              ) : (
                <Badge variant="secondary" className="backdrop-blur">
                  Disponible
                </Badge>
              ))}
            {onSale && !soldOut && <Badge className="bg-destructive text-white">Oferta</Badge>}
            {product.has_decants && (
              <Badge variant="secondary" className="backdrop-blur">
                Decants
              </Badge>
            )}
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-1 p-3 sm:p-4">
          {product.brand_name && (
            <p className="truncate text-[0.7rem] tracking-[0.18em] text-muted-foreground uppercase">
              {product.brand_name}
            </p>
          )}
          <h3 className="line-clamp-2 font-heading text-sm leading-snug sm:text-base">{product.name}</h3>
          <p className="text-xs text-muted-foreground">
            {[variant ? variantLabel(variant) : null, product.concentration].filter(Boolean).join(" · ")}
          </p>
          {notes.length > 0 && (
            <p className="line-clamp-1 hidden text-xs text-muted-foreground/80 sm:block">{notes.join(", ")}</p>
          )}
          <div className="mt-auto pt-2">
            {variant && (
              <Price
                amount={variant.retail_price}
                compareAt={variant.compare_at_price}
                symbol={currencySymbol}
                className="text-sm sm:text-base"
              />
            )}
          </div>
          {catalog && (
            <span className="pt-1 text-xs font-medium text-primary underline-offset-4 group-hover:underline motion-safe:transition-opacity motion-safe:duration-200 pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100">
              Ver detalles
            </span>
          )}
        </div>
      </Link>
      {variant && (
        <div className="relative z-10 px-3 pb-3 sm:px-4 sm:pb-4">
          {soldOut ? (
            <Button asChild variant="outline" className="min-h-11 w-full">
              <Link href={`/producto/${product.slug}`}>Avísame</Link>
            </Button>
          ) : (
            <AddToCartButton
              item={toCartItem(product, variant)}
              label={catalog ? `Agregar ${variantLabel(variant)}` : undefined}
              className={cn(
                "w-full",
                catalog &&
                  "h-auto px-2 py-2 text-xs whitespace-normal motion-safe:transition-[opacity,background-color] motion-safe:duration-200 motion-reduce:transition-none pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-focus-within:pointer-events-auto pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:opacity-100",
              )}
            />
          )}
        </div>
      )}
    </article>
  );
}
