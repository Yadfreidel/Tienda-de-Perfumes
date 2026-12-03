import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { CashAdmin } from "@/features/pos/cash-admin";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Caja" };

async function Guard() {
  await requirePermission("usar_pos", "/pos/caja");
  return <CashAdmin />;
}

export default function CashPage() {
  return (
    <>
      <PageHeader
        title="Caja"
        description="Apertura y cierre por turno: lo cobrado por cada método y el efectivo que debe haber en la gaveta."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
