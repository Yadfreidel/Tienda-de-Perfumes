import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ProductForm } from "@/features/catalogo/product-form";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Editar producto" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Guard({ params }: { params: PageProps<"/inventario/productos/[id]">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requirePermission("gestionar_productos", `/inventario/productos/${id}`);
  return <ProductForm productId={id} />;
}

export default function EditProductPage({ params }: PageProps<"/inventario/productos/[id]">) {
  return (
    <>
      <PageHeader title="Editar producto" />
      <Suspense>
        <Guard params={params} />
      </Suspense>
    </>
  );
}
