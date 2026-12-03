import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { SuppliersAdmin } from "@/features/inventario/suppliers-admin";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Suplidores" };

async function Guard() {
  await requirePermission("gestionar_inventario", "/inventario/suplidores");
  return <SuppliersAdmin />;
}

export default function SuppliersPage() {
  return (
    <>
      <PageHeader title="Suplidores" description="Nada se borra: un suplidor que ya no usa se desactiva." />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
