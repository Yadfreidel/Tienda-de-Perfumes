import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProductGrid } from "@/components/product/product-grid";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CatalogSidebar, CatalogToolbar } from "@/features/tienda/catalog-filters";
import { getBrands, getCatalog, getCategories, getStoreSettings } from "@/features/tienda/data";
import { parseCatalogFilters } from "@/features/tienda/normalize";
import type { CatalogFilters } from "@/features/tienda/types";
import styles from "@/features/tienda/storefront.module.css";

export const metadata: Metadata = {
  title: "Catálogo",
  description: "Perfumes árabes, de diseñador y nicho. Frascos completos y decants.",
};

function pageHref(filters: CatalogFilters, page: number): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...filters, pagina: page })) {
    if (v === undefined || v === false || (k === "orden" && v === "novedad") || (k === "pagina" && v === 1)) continue;
    sp.set(k, k === "decants" ? "1" : String(v));
  }
  const s = sp.toString();
  return `/catalogo${s ? `?${s}` : ""}`;
}

async function CatalogResults({ searchParams }: { searchParams: PageProps<"/catalogo">["searchParams"] }) {
  const filters = parseCatalogFilters(await searchParams);
  const [catalog, categories, brands, settings] = await Promise.all([
    getCatalog(filters),
    getCategories(),
    getBrands(),
    getStoreSettings(),
  ]);

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <CatalogSidebar filters={filters} categories={categories} brands={brands} />
      <div className="flex flex-col gap-6">
        {filters.q && (
          <p className="text-lg">
            Resultados para <span className="font-semibold">“{filters.q}”</span>
          </p>
        )}
        <CatalogToolbar filters={filters} categories={categories} brands={brands} total={catalog.total} />
        {catalog.products.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed py-16 text-center">
            <p className="text-muted-foreground">No encontramos productos con esos filtros.</p>
            <Button asChild variant="outline">
              <Link href="/catalogo">Ver todo el catálogo</Link>
            </Button>
          </div>
        ) : (
          <ProductGrid products={catalog.products} currencySymbol={settings.currency_symbol} catalog />
        )}
        {catalog.pages > 1 && (
          <nav aria-label="Paginación" className="flex items-center justify-center gap-2">
            {catalog.page > 1 && (
              <Button asChild variant="outline" className="min-h-11">
                <Link href={pageHref(filters, catalog.page - 1)}>Anterior</Link>
              </Button>
            )}
            <span className="px-3 text-sm text-muted-foreground">
              Página {catalog.page} de {catalog.pages}
            </span>
            {catalog.page < catalog.pages && (
              <Button asChild variant="outline" className="min-h-11">
                <Link href={pageHref(filters, catalog.page + 1)}>Siguiente</Link>
              </Button>
            )}
          </nav>
        )}
      </div>
    </div>
  );
}

function CatalogSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
      <Skeleton className="hidden h-96 lg:block" />
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3 sm:gap-5">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="aspect-[3/4.4] rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export default function CatalogPage({ searchParams }: PageProps<"/catalogo">) {
  return (
    <div className={styles.storefront}>
      <div className={styles.catalog}>
        <h1 className={styles.sectionTitle}>Catálogo</h1>
        <Suspense fallback={<CatalogSkeleton />}>
          <CatalogResults searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
