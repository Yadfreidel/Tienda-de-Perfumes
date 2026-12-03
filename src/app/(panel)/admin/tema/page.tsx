import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { ThemeEditor } from "@/features/tema/theme-editor";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Marca y colores" };

async function Guard() {
  await requirePermission("gestionar_tienda", "/admin/tema");
  return <ThemeEditor />;
}

export default function ThemePage() {
  return (
    <>
      <PageHeader
        title="Marca y colores"
        description="Logo, paleta, botones y tipografía. Los cambios se aplican a toda la app al publicar."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
