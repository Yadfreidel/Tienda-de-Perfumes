import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { InvoiceDetail } from "@/features/pos/invoice-detail";
import { requireAnyPermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Factura" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Guard({ params }: { params: PageProps<"/pos/facturas/[id]">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireAnyPermission(["usar_pos", "ver_reportes"], `/pos/facturas/${id}`);
  return <InvoiceDetail id={id} />;
}

export default function InvoicePage({ params }: PageProps<"/pos/facturas/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <Guard params={params} />
    </Suspense>
  );
}
