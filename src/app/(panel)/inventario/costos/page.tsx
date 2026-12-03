import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { CostHistory } from "@/features/inventario/cost-history";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Historial de costos" };

async function Guard() {
  await requirePermission("ver_costos", "/inventario/costos");
  return <CostHistory />;
}

export default function CostsPage() {
  return (
    <>
      <PageHeader
        title="Historial de costos"
        description="Cómo cambia el costo real de cada perfume en cada compra, y cuánto vale el inventario."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
