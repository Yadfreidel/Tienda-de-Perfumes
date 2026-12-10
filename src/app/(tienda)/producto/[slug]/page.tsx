import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft } from "lucide-react";
import { ProductGrid } from "@/components/product/product-grid";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { getAllProductSlugs, getProductBySlug, getRelatedProducts, getStoreSettings } from "@/features/tienda/data";
import { GENDER_LABELS } from "@/features/tienda/types";
import { ProductGallery } from "@/features/tienda/product-gallery";
import { VariantPicker } from "@/features/tienda/variant-picker";

export async function generateStaticParams() {
  const slugs = await getAllProductSlugs();
  // Next exige al menos un valor; uno inexistente responde 404.
  return (slugs.length ? slugs : ["sin-productos"]).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/producto/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return { title: "Producto no encontrado" };
  return {
    title: product.name,
    description: product.description ?? `${product.name} de ${product.brand_name ?? ""}`.trim(),
    openGraph: { images: product.image_url ?? undefined },
  };
}

async function ProductDetails({ params }: PageProps<"/producto/[slug]">) {
  const { slug } = await params;
  const [product, settings] = await Promise.all([getProductBySlug(slug), getStoreSettings()]);
  if (!product) notFound();
  const related = await getRelatedProducts(product);

  const notes = [
    { label: "Salida", items: product.notes_top },
    { label: "Corazón", items: product.notes_heart },
    { label: "Fondo", items: product.notes_base },
  ].filter((n) => n.items.length > 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:py-10">
      <Link
        href="/catalogo"
        className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" /> Catálogo
      </Link>

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-14">
        <ProductGallery
          image={product.image_url}
          gallery={product.gallery}
          name={product.name}
          brand={product.brand_name}
        />

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            {product.brand_name && (
              <Link
                href={`/catalogo?marca=${product.brand_slug}`}
                className="text-xs tracking-[0.25em] text-muted-foreground uppercase hover:text-foreground"
              >
                {product.brand_name}
              </Link>
            )}
            <h1 className="font-heading text-3xl tracking-wide sm:text-4xl">{product.name}</h1>
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">{GENDER_LABELS[product.gender]}</Badge>
              {product.concentration && <Badge variant="secondary">{product.concentration}</Badge>}
              {product.category_name && <Badge variant="outline">{product.category_name}</Badge>}
            </div>
          </div>

          <Suspense fallback={<Skeleton className="h-44 rounded-2xl" />}>
            <VariantPicker product={product} currencySymbol={settings.currency_symbol} />
          </Suspense>

          {product.description && <p className="leading-relaxed text-muted-foreground">{product.description}</p>}

          {notes.length > 0 && (
            <section aria-labelledby="notas" className="rounded-xl border bg-card p-4">
              <h2 id="notas" className="mb-3 font-heading text-lg tracking-wider">
                Notas olfativas
              </h2>
              <dl className="grid gap-3">
                {notes.map((n) => (
                  <div key={n.label} className="grid grid-cols-[80px_1fr] gap-2 text-sm">
                    <dt className="text-muted-foreground">{n.label}</dt>
                    <dd>{n.items.join(", ")}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>

      {related.length > 0 && (
        <section className="pt-14" aria-labelledby="relacionados">
          <h2 id="relacionados" className="mb-6 font-heading text-2xl tracking-wider">
            También te puede gustar
          </h2>
          <ProductGrid products={related} currencySymbol={settings.currency_symbol} priorityCount={0} />
        </section>
      )}
    </div>
  );
}

export default function ProductPage(props: PageProps<"/producto/[slug]">) {
  return (
    <Suspense
      fallback={
        <div aria-busy="true" className="mx-auto grid max-w-7xl gap-8 px-4 py-10 lg:grid-cols-2">
          <Skeleton className="aspect-square rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      }
    >
      <ProductDetails {...props} />
    </Suspense>
  );
}
