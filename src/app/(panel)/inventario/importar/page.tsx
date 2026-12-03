import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { BulkPhotos } from "@/features/inventario/bulk-photos";
import { ImportWizard } from "@/features/inventario/import-wizard";
import { requirePermissions } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Importar inventario" };

async function Guard() {
  await requirePermissions(["gestionar_inventario", "gestionar_productos", "ver_costos"], "/inventario/importar");
  return (
    <div className="flex flex-col gap-6">
      <ImportWizard />
      <BulkPhotos />
    </div>
  );
}

export default function ImportPage() {
  return (
    <>
      <PageHeader
        title="Importar inventario"
        description="Cargue su inventario actual desde Excel o CSV como lotes de apertura, con su costo."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
