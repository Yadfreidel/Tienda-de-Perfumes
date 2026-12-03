import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/providers";
import { getStoreSettings, getTheme } from "@/features/tienda/data";
import { themeToCss } from "@/features/tema/theme";
import { SITE_URL } from "@/lib/env";
import { fontVariables } from "./fonts";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, theme] = await Promise.all([getStoreSettings(), getTheme()]);
  const title = settings.business_name;
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: `${title} · ${settings.slogan ?? ""}`.trim(), template: `%s · ${title}` },
    description: settings.description ?? undefined,
    applicationName: title,
    appleWebApp: { capable: true, title, statusBarStyle: "black-translucent" },
    icons: {
      icon: theme.favicon_url ?? "/pwa-icon/64",
      apple: "/pwa-icon/180",
    },
    openGraph: {
      title,
      description: settings.description ?? undefined,
      images: theme.hero_image_url ?? theme.logo_url ?? undefined,
      locale: "es_DO",
      type: "website",
    },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const theme = await getTheme();
  return {
    themeColor: theme.colors.background,
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = await getTheme();
  return (
    <html
      lang="es-DO"
      className={`${fontVariables} ${theme.mode === "dark" ? "dark" : ""}`}
      data-button-style={theme.button_style}
      suppressHydrationWarning
    >
      <head>
        <style id="theme-vars" dangerouslySetInnerHTML={{ __html: themeToCss(theme) }} />
      </head>
      <body className="min-h-dvh">
        <Providers mode={theme.mode}>{children}</Providers>
      </body>
    </html>
  );
}
