import type { CartItem } from "@/features/carrito/cart-math";
import type { CatalogProduct, CatalogVariant } from "./types";

export function isLowStock(variant: CatalogVariant): boolean {
  const units = variant.available_units ?? 0;
  return variant.in_stock && units >= 1 && units <= 3;
}

/** Igual que la etiqueta que guarda create_order: "100 ml" o "Decant 10 ml". */
export function variantLabel(v: Pick<CatalogVariant, "kind" | "size_ml">): string {
  const ml = Number(v.size_ml).toString();
  return v.kind === "decant" ? `Decant ${ml} ml` : `${ml} ml`;
}

/** Variante que se agrega desde la tarjeta: el frasco más grande con existencia. */
export function defaultVariant(p: Pick<CatalogProduct, "variants">): CatalogVariant | undefined {
  const available = p.variants.filter((v) => v.in_stock);
  const pool = available.length ? available : p.variants;
  const bottles = pool.filter((v) => v.kind === "bottle");
  return (bottles.length ? bottles : pool).reduce<CatalogVariant | undefined>(
    (best, v) => (!best || v.size_ml > best.size_ml ? v : best),
    undefined,
  );
}

export function toCartItem(p: CatalogProduct, v: CatalogVariant, quantity = 1): CartItem {
  return {
    variantId: v.id,
    productId: p.id,
    productSlug: p.slug,
    name: p.name,
    brand: p.brand_name,
    variantLabel: variantLabel(v),
    unitPrice: v.retail_price,
    imageUrl: p.image_url,
    quantity,
  };
}
