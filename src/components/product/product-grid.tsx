import type { CatalogProduct } from "@/features/tienda/types";
import { ProductCard } from "./product-card";

/** 2 columnas en celular, 3 en tablet, 4 en PC. */
export function ProductGrid({
  products,
  currencySymbol,
  priorityCount = 4,
  catalog = false,
}: {
  products: CatalogProduct[];
  currencySymbol: string;
  priorityCount?: number;
  catalog?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 lg:gap-6">
      {products.map((p, i) => (
        <ProductCard
          key={p.id}
          product={p}
          currencySymbol={currencySymbol}
          priority={i < priorityCount}
          catalog={catalog}
        />
      ))}
    </div>
  );
}
