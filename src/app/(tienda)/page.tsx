import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Crown } from "lucide-react";
import { ProductGrid } from "@/components/product/product-grid";
import { Button } from "@/components/ui/button";
import { getBestSellers, getCategories, getFeaturedProducts, getStoreSettings, getTheme } from "@/features/tienda/data";

export default async function HomePage() {
  const [settings, theme, featured, bestSellers, categories] = await Promise.all([
    getStoreSettings(),
    getTheme(),
    getFeaturedProducts(8),
    getBestSellers(8),
    getCategories(),
  ]);

  const shortcuts = [
    { href: "/catalogo?genero=hombre", label: "Hombre" },
    { href: "/catalogo?genero=mujer", label: "Mujer" },
    { href: "/catalogo?genero=unisex", label: "Unisex" },
    ...categories.map((c) => ({ href: `/catalogo?categoria=${c.slug}`, label: c.name })),
    { href: "/catalogo?decants=1", label: "Decants" },
  ];

  return (
    <>
      <section className="relative overflow-hidden border-b">
        {theme.hero_image_url ? (
          <Image src={theme.hero_image_url} alt="" fill priority sizes="100vw" className="object-cover opacity-40" />
        ) : (
          <div
            className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_20%,var(--secondary),var(--background)_65%)]"
            aria-hidden
          />
        )}
        <div className="relative mx-auto flex max-w-5xl flex-col items-center gap-6 px-4 py-16 text-center sm:py-24 lg:py-32">
          {theme.logo_url ? (
            <Image
              src={theme.logo_url}
              alt={settings.business_name}
              width={180}
              height={180}
              priority
              className="size-32 rounded-full sm:size-44"
            />
          ) : (
            <Crown className="size-14 text-primary" strokeWidth={1.2} aria-hidden />
          )}
          <h1 className="text-metal font-heading text-4xl tracking-[0.12em] uppercase sm:text-6xl">
            {settings.business_name}
          </h1>
          <p className="max-w-xl font-heading text-base tracking-[0.35em] text-muted-foreground uppercase sm:text-lg">
            {settings.hero_title ?? settings.slogan}
          </p>
          {settings.hero_subtitle && <p className="max-w-xl text-muted-foreground">{settings.hero_subtitle}</p>}
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Button asChild size="lg" className="min-h-12 px-8 text-base">
              <Link href="/catalogo">Ver catálogo</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="min-h-12 px-8 text-base">
              <Link href="/catalogo?decants=1">Probar con decants</Link>
            </Button>
          </div>
        </div>
      </section>

      <nav aria-label="Categorías" className="mx-auto max-w-7xl px-4 pt-8">
        <ul className="-mx-4 flex scrollbar-none gap-2 overflow-x-auto px-4 sm:flex-wrap sm:justify-center">
          {shortcuts.map((s) => (
            <li key={s.href} className="shrink-0">
              <Link
                href={s.href}
                className="inline-flex min-h-11 items-center rounded-full border px-5 text-sm tracking-wide transition-colors hover:border-primary hover:text-primary"
              >
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {featured.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-12" aria-labelledby="destacados">
          <div className="mb-6 flex items-end justify-between gap-4">
            <h2 id="destacados" className="font-heading text-2xl tracking-wider sm:text-3xl">
              Destacados
            </h2>
            <Link
              href="/catalogo"
              className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              Ver todo <ArrowRight className="size-4" />
            </Link>
          </div>
          <ProductGrid products={featured} currencySymbol={settings.currency_symbol} />
        </section>
      )}

      {bestSellers.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-14" aria-labelledby="vendidos">
          <div className="mb-6 flex items-end justify-between gap-4">
            <h2 id="vendidos" className="font-heading text-2xl tracking-wider sm:text-3xl">
              Lo más vendido
            </h2>
            <Link
              href="/catalogo?orden=vendidos"
              className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              Ver más <ArrowRight className="size-4" />
            </Link>
          </div>
          <ProductGrid products={bestSellers} currencySymbol={settings.currency_symbol} priorityCount={0} />
        </section>
      )}

      {featured.length === 0 && bestSellers.length === 0 && (
        <p className="mx-auto max-w-7xl px-4 py-16 text-center text-muted-foreground">
          Muy pronto verás aquí nuestras fragancias.
        </p>
      )}
    </>
  );
}
