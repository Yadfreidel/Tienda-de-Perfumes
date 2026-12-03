import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { PurchasesList } from "@/features/inventario/purchases-list";
import { requirePermissions } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Compras y contenedores" };

async function Guard() {
  await requirePermissions(["gestionar_inventario", "ver_costos"], "/inventario/compras");
  return <PurchasesList />;
}

export default function PurchasesPage() {
  return (
    <>
      <PageHeader
        title="Compras y contenedores"
        description="Cada compra recibida crea un lote por producto con su costo real (precio del suplidor + gastos repartidos)."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
