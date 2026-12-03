import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { HoursEditor } from "@/features/admin/hours-editor";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Horario" };

async function Guard() {
  await requirePermission("gestionar_tienda", "/admin/horario");
  return <HoursEditor />;
}

export default function HoursPage() {
  return (
    <>
      <PageHeader
        title="Horario"
        description="Cuando la tienda está cerrada se ve en gris, se bloquea el envío de pedidos y aparece la cuenta regresiva."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
