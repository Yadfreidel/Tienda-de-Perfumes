import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { WaitlistAdmin } from "@/features/inventario/waitlist-admin";
import { getStoreSettings } from "@/features/tienda/data";
import { SITE_URL } from "@/lib/env";
import { requireAnyPermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Lista de espera" };

async function Guard() {
  await requireAnyPermission(["gestionar_inventario", "gestionar_pedidos"], "/inventario/lista-espera");
  const settings = await getStoreSettings();
  return <WaitlistAdmin businessName={settings.business_name} siteUrl={SITE_URL} />;
}

export default function WaitlistPage() {
  return (
    <>
      <PageHeader
        title="Lista de espera"
        description="Clientes que pidieron aviso cuando llegue un producto agotado."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
