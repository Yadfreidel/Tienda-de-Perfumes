import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ProductForm } from "@/features/catalogo/product-form";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Nuevo producto" };

async function Guard() {
  await requirePermission("gestionar_productos", "/inventario/productos/nuevo");
  return <ProductForm />;
}

export default function NewProductPage() {
  return (
    <>
      <PageHeader title="Nuevo producto" />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
