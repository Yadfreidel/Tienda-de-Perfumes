import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { NamedList } from "@/features/catalogo/named-list";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Marcas y categorías" };

async function Guard() {
  await requirePermission("gestionar_productos", "/inventario/catalogo");
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <NamedList kind="brands" />
      <NamedList kind="categories" />
    </div>
  );
}

export default function CatalogAdminPage() {
  return (
    <>
      <PageHeader
        title="Marcas y categorías"
        description="Hombre, mujer y unisex se eligen en cada producto. Las categorías agrupan familias: árabes, diseñador, nicho…"
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
