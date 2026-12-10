import { Suspense } from "react";
import { io } from "next/cache";
import { AnnouncementPanel } from "@/features/anuncios/panel";
import { getStoreSettings } from "@/features/tienda/data";
import { normalizeProduct } from "@/features/tienda/normalize";
import { requirePermission } from "@/lib/permissions/server";
import { getServerSupabase } from "@/lib/supabase/server";

async function Announcements() {
  await io();
  await requirePermission("gestionar_productos", "/anuncios");
  const [supabase, settings] = await Promise.all([getServerSupabase(), getStoreSettings()]);
  const [ads, catalog] = await Promise.all([
    supabase
      .from("announcements")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
    supabase.from("catalog_products").select("*").order("name").order("id"),
  ]);
  if (ads.error || catalog.error) {
    return <p role="alert">No se pudieron cargar los anuncios y el catálogo. Vuelve a intentarlo.</p>;
  }
  const products = catalog.data.map(normalizeProduct).map(({ id, name, slug, image_url, variants }) => ({
    id,
    name,
    slug,
    image_url,
    variants,
  }));
  return (
    <AnnouncementPanel
      rows={ads.data}
      products={products}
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
