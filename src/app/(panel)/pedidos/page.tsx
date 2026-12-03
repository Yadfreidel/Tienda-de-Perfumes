import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { OrdersBoard } from "@/features/pedidos/orders-board";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Pedidos" };

async function Guard() {
  await requirePermission("gestionar_pedidos", "/pedidos");
  return <OrdersBoard />;
}

export default function OrdersPage() {
  return (
    <>
      <PageHeader title="Pedidos" description="Pedidos web en vivo. Los nuevos aparecen solos." />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
