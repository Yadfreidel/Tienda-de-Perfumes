import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { CustomersList } from "@/features/clientes/customers-list";
import { requireAnyPermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Clientes" };

async function Guard() {
  await requireAnyPermission(["gestionar_clientes", "usar_pos"], "/clientes");
  return <CustomersList />;
}

export default function CustomersPage() {
  return (
    <>
      <PageHeader title="Clientes" description="Clientes de la tienda y del punto de venta, con su saldo a crédito." />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
