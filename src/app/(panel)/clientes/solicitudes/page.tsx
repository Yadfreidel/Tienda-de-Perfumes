import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Applications } from "@/features/clientes/applications";
import { getStoreSettings } from "@/features/tienda/data";
import { SITE_URL } from "@/lib/env";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Solicitudes mayoristas" };

async function Guard() {
  await requirePermission("gestionar_clientes", "/clientes/solicitudes");
  const settings = await getStoreSettings();
  return <Applications businessName={settings.business_name} storeUrl={SITE_URL.replace(/\/$/, "")} />;
}

export default function ApplicationsPage() {
  return (
    <>
      <PageHeader
        title="Solicitudes mayoristas"
        description="Aprueba o rechaza las cuentas mayoristas. Al aprobar puedes darle crédito."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
