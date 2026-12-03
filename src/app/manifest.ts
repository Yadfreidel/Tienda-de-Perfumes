import type { MetadataRoute } from "next";
import { getStoreSettings, getTheme } from "@/features/tienda/data";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const [settings, theme] = await Promise.all([getStoreSettings(), getTheme()]);
  return {
    name: settings.business_name,
    short_name: settings.business_name.replace(/\s*fragrances?$/i, ""),
    description: settings.description ?? settings.slogan ?? undefined,
    lang: "es-DO",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: theme.colors.background,
    theme_color: theme.colors.background,
    categories: ["shopping", "lifestyle"],
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Catálogo", url: "/catalogo" },
      { name: "Carrito", url: "/carrito" },
      { name: "Panel", url: "/panel" },
    ],
  };
}
