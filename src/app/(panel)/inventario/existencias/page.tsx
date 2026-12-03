import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { StockTable } from "@/features/inventario/stock-table";
import { requireAnyPermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Existencias" };

async function Guard() {
  await requireAnyPermission(["gestionar_inventario", "usar_pos"], "/inventario/existencias");
  return <StockTable />;
}

export default function StockPage() {
  return (
    <>
      <PageHeader
        title="Existencias"
        description="Stock por frasco, sumado de todos sus lotes. Los decants descuentan en ml del frasco madre."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
