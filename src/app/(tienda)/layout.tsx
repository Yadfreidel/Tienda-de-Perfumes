import { Suspense } from "react";
import { StoreAnnouncement } from "@/features/anuncios/store-announcement";
import { CartSheet } from "@/features/carrito/cart-sheet";
import { StatusBanner } from "@/features/horario/status-banner";
import { StoreStatusProvider } from "@/features/horario/status-provider";
import { BottomNav } from "@/features/tienda/bottom-nav";
import { getCategories, getHours, getStoreSettings, getTheme } from "@/features/tienda/data";
import { StoreFooter } from "@/features/tienda/store-footer";
import { StoreHeader, type NavLink } from "@/features/tienda/store-header";
import { WhatsAppFab } from "@/features/tienda/whatsapp-fab";

export default async function StoreLayout({ children }: LayoutProps<"/">) {
  const [settings, theme, hours, categories] = await Promise.all([
    getStoreSettings(),
    getTheme(),
    getHours(),
    getCategories(),
  ]);

  const links: NavLink[] = [
    { href: "/catalogo", label: "Catálogo" },
    { href: "/catalogo?genero=hombre", label: "Hombre" },
    { href: "/catalogo?genero=mujer", label: "Mujer" },
    ...categories.slice(0, 2).map((c) => ({ href: `/catalogo?categoria=${c.slug}`, label: c.name })),
    { href: "/catalogo?decants=1", label: "Decants" },
    { href: "/mayoreo", label: "Mayoreo" },
    { href: "/contacto", label: "Contacto" },
  ];

  return (
    <StoreStatusProvider hours={hours}>
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Saltar al contenido
      </a>
      {settings.announcement && (
        <div className="bg-primary px-4 py-1.5 text-center text-xs font-medium tracking-wide text-primary-foreground">
          {settings.announcement}
        </div>
      )}
      <StatusBanner />
      <Suspense>
        <StoreHeader
          logoUrl={theme.logo_url}
          businessName={settings.business_name}
          currencySymbol={settings.currency_symbol}
          links={links}
        />
      </Suspense>
      <main id="contenido" tabIndex={-1} className="pb-safe-nav min-h-[60dvh]">
        {children}
      </main>
      <div className="pb-safe-nav">
        <StoreFooter settings={settings} logoUrl={theme.logo_url} />
      </div>
      <Suspense>
        <BottomNav />
      </Suspense>
      <WhatsAppFab number={settings.whatsapp_number} businessName={settings.business_name} />
      <Suspense>
        <CartSheet currencySymbol={settings.currency_symbol} />
      </Suspense>
      <Suspense>
        <StoreAnnouncement currency={settings.currency_symbol} />
      </Suspense>
    </StoreStatusProvider>
  );
}
