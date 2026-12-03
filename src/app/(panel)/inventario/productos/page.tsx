import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ProductsTable } from "@/features/catalogo/products-table";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Productos" };

async function Guard() {
  await requirePermission("gestionar_productos", "/inventario/productos");
  return <ProductsTable />;
}

export default function ProductsPage() {
  return (
    <>
      <PageHeader
        title="Productos"
        description="Catálogo, presentaciones y precios al detalle. El stock por lotes llega en la Fase 2."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
