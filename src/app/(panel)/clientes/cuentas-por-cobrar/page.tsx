import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Receivables } from "@/features/clientes/receivables";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Cuentas por cobrar" };

async function Guard() {
  await requirePermission("gestionar_clientes", "/clientes/cuentas-por-cobrar");
  return <Receivables />;
}

export default function ReceivablesPage() {
  return (
    <>
      <PageHeader
        title="Cuentas por cobrar"
        description="Saldos a crédito por antigüedad. El vencimiento se calcula con los días de crédito de cada cliente."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
