import { Suspense } from "react";
import { io } from "next/cache";
import { AnnouncementPanel } from "@/features/anuncios/panel";
import { getStoreSettings } from "@/features/tienda/data";
import { requirePermission } from "@/lib/permissions/server";
import { getServerSupabase } from "@/lib/supabase/server";

async function Announcements() {
  await io();
  await requirePermission("gestionar_productos", "/anuncios");
  const [supabase, settings] = await Promise.all([getServerSupabase(), getStoreSettings()]);
  const [ads, variants, catalog] = await Promise.all([
    supabase
      .from("announcements")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
    supabase
      .from("product_variants")
      .select("id, sku, size_ml, retail_price, compare_at_price, products(name, slug, image_url)")
      .not("compare_at_price", "is", null)
      .order("sku"),
    supabase.from("catalog_products").select("variants"),
  ]);
  if (ads.error || variants.error || catalog.error) {
    return <p role="alert">No se pudieron cargar los anuncios y las ofertas. Vuelve a intentarlo.</p>;
  }
  const available = new Set(
    catalog.data.flatMap(({ variants }) =>
      Array.isArray(variants)
        ? variants.flatMap((variant) =>
            variant &&
            typeof variant === "object" &&
            !Array.isArray(variant) &&
            variant.in_stock === true &&
            typeof variant.id === "string"
              ? [variant.id]
              : [],
          )
        : [],
    ),
  );
  const offers = variants.data.flatMap((variant) =>
    variant.products && variant.compare_at_price != null && variant.compare_at_price > variant.retail_price
      ? [
          {
            id: variant.id,
            title: `${variant.products.name} · ${variant.size_ml} ml · ${variant.sku}`,
            image: variant.products.image_url,
            destination: `/producto/${variant.products.slug}?presentacion=${variant.id}`,
            price: variant.retail_price,
            compareAt: variant.compare_at_price,
            available: available.has(variant.id),
          },
        ]
      : [],
  );
  return (
    <AnnouncementPanel
      rows={ads.data}
      offers={offers}
      timezone={settings.timezone}
      currency={settings.currency_symbol}
      now={new Date().getTime()}
    />
  );
}

export default function AnnouncementsPage() {
  return (
    <Suspense fallback={<p aria-busy="true">Cargando anuncios…</p>}>
      <Announcements />
    </Suspense>
  );
}
