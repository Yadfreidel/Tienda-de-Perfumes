import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ProductGrid } from "@/components/product/product-grid";
import { Button } from "@/components/ui/button";
import { getBestSellers, getCategories, getFeaturedProducts, getStoreSettings, getTheme } from "@/features/tienda/data";
import { HomeMotion } from "@/features/tienda/home-motion";
import scene from "@/features/tienda/hero-scene.module.css";
import styles from "@/features/tienda/storefront.module.css";

const ribbonText = "THE ART OF PRESENCE ✦ LIMEN 7 FRAGRANCES ✦";
const ribbonRepeats = Array.from({ length: 6 }, (_, index) => index);

function HomeRibbon({ placement }: { placement: "catalog" | "footer" }) {
  return (
    <div className={placement === "catalog" ? styles.catalogRibbon : styles.footerRibbon}>
      {placement === "catalog" && <div className={styles.catalogDivider} data-home-divider aria-hidden="true" />}
      <div className={styles.ribbonViewport}>
        <p className={styles.ribbonLabel}>{ribbonText}</p>
        <div className={styles.ribbonTrack} aria-hidden="true">
          {[0, 1].map((group) => (
            <div key={group} className={styles.ribbonGroup}>
              {ribbonRepeats.map((repeat) => <span key={repeat}>{ribbonText}</span>)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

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
    { href: "/mayoreo", label: "Mayoreo" },
  ];

  return (
    <HomeMotion className={styles.storefront}>
      <section className={styles.hero}>
        <div className={styles.heroInner}>
          <div className={styles.heroContent}>
            <div className={styles.heroCopy}>
              <p className={styles.slogan}>{settings.hero_title ?? settings.slogan ?? "The Art of Presence."}</p>
              <h1>
                Tu esencia
                <br /> deja huella.
              </h1>
              <p className={styles.heroSubtitle}>{settings.hero_subtitle ?? "Perfumes y decants para cada ocasión."}</p>
            </div>
            <div className={styles.heroActions}>
              <Button asChild size="lg" className={styles.silver}>
                <Link href="/catalogo" className={styles.heroCatalogLink}>Explorar catálogo</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className={styles.pill}>
                <Link href="/catalogo?decants=1" className={styles.heroDecantsLink}>Probar con decants</Link>
              </Button>
            </div>
          </div>
          <div className={styles.heroArt} aria-hidden="true">
            <div className={theme.hero_image_url ? scene.frame : `${scene.frame} ${scene.defaultFrame}`}>
              {theme.hero_image_url ? (
                // Portada subida desde Admin → Marca y colores.
                <Image
                  src={theme.hero_image_url}
                  alt=""
                  fill
                  preload
                  sizes="(min-width: 1280px) 704px, (min-width: 768px) 50vw, 100vw"
                  className={scene.photo}
                />
              ) : (
                <>
                  <Image src="/limen7-portada.webp" alt="" fill preload unoptimized className={scene.backdrop} />
                  <div className={scene.haze}>
                    <span className={scene.amber} />
                    <span className={scene.gray} />
                    <span className={scene.floor} />
                  </div>
                  <div className={scene.bottle} />
                  <div className={scene.glint} data-home-rim>
                    <span className={scene.rim} />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <HomeRibbon placement="catalog" />
      <nav aria-label="Categorías" className={styles.shortcuts}>
        <h2 className={styles.sectionTitle}>Explora el catálogo</h2>
        <ul className={styles.shortcutList}>
          <li>
            <Link href="/catalogo" className={styles.silver}>
              Todos
            </Link>
          </li>
          {shortcuts.map((s) => (
            <li key={s.href} className="shrink-0">
              <Link href={s.href} className={styles.pill}>
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {featured.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-5 sm:pt-7" aria-labelledby="destacados" data-home-featured>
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
      <HomeRibbon placement="footer" />
    </HomeMotion>
  );
}
