import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { InvoicesList } from "@/features/pos/invoices-list";
import { requireAnyPermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Facturas" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Guard({ searchParams }: { searchParams: PageProps<"/pos/facturas">["searchParams"] }) {
  await requireAnyPermission(["usar_pos", "ver_reportes"], "/pos/facturas");
  const sp = await searchParams;
  const caja = typeof sp.caja === "string" && UUID.test(sp.caja) ? sp.caja : null;
  return <InvoicesList sessionId={caja} />;
}

export default function InvoicesPage({ searchParams }: PageProps<"/pos/facturas">) {
  return (
    <>
      <PageHeader
        title="Facturas"
        description="Numeración propia sin saltos. Las facturas nunca se borran: se anulan o se hace una devolución."
      />
      <Suspense>
        <Guard searchParams={searchParams} />
      </Suspense>
    </>
  );
}
