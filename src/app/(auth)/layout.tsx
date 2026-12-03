import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { getStoreSettings, getTheme } from "@/features/tienda/data";

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  const [settings, theme] = await Promise.all([getStoreSettings(), getTheme()]);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-[radial-gradient(ellipse_at_top,var(--secondary),var(--background)_60%)] px-4 py-10">
      <Link href="/" aria-label="Volver a la tienda">
        <Logo logoUrl={theme.logo_url} name={settings.business_name} size={56} />
      </Link>
      <main className="w-full max-w-sm">{children}</main>
    </div>
  );
}
