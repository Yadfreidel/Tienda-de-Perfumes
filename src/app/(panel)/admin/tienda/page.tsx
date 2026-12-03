import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { StoreSettingsForm } from "@/features/admin/store-settings-form";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Datos de la tienda" };

async function Guard() {
  await requirePermission("gestionar_tienda", "/admin/tienda");
  return <StoreSettingsForm />;
}

export default function StoreSettingsPage() {
  return (
    <>
      <PageHeader title="Datos de la tienda" description="Negocio, contacto, redes, entregas, pagos y políticas." />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
