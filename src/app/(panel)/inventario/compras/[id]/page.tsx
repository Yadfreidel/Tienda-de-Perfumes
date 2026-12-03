import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PurchaseEditor } from "@/features/inventario/purchase-editor";
import { requirePermissions } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Compra" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Guard({ params }: { params: PageProps<"/inventario/compras/[id]">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requirePermissions(["gestionar_inventario", "ver_costos"], `/inventario/compras/${id}`);
  return <PurchaseEditor id={id} />;
}

export default function PurchasePage({ params }: PageProps<"/inventario/compras/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <Guard params={params} />
    </Suspense>
  );
}
