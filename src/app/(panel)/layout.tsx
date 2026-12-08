import type { Metadata } from "next";
import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { PanelProviders } from "@/features/panel/panel-providers";
import { visibleNav } from "@/features/panel/nav";
import { PanelNav } from "@/features/panel/panel-nav";
import styles from "@/features/panel/panel.module.css";
import { getStoreSettings, getTheme } from "@/features/tienda/data";
import { requireStaff } from "@/lib/permissions/server";

export const metadata: Metadata = {
  title: { default: "Panel", template: "%s · Panel" },
  robots: { index: false, follow: false },
};

async function PanelShell({ children }: { children: React.ReactNode }) {
  const [access, settings, theme] = await Promise.all([requireStaff(), getStoreSettings(), getTheme()]);
  return (
    <PanelProviders access={access} currencySymbol={settings.currency_symbol}>
      <div className={`${styles.shell} min-h-dvh bg-background text-foreground lg:flex`}>
        <PanelNav
          items={visibleNav(access)}
          logoUrl={theme.logo_url}
          businessName={settings.business_name}
          email={access.email}
        />
        <main className="min-w-0 flex-1 pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8">{children}</div>
        </main>
      </div>
    </PanelProviders>
  );
}

export default function PanelLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-dvh place-items-center" aria-busy>
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <PanelShell>{children}</PanelShell>
    </Suspense>
  );
}
