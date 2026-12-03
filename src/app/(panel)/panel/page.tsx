import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Dashboard } from "@/features/panel/dashboard";

export const metadata: Metadata = { title: "Inicio" };

export default function PanelHome() {
  return (
    <>
      <PageHeader title="Panel" description="Resumen del día." />
      <Dashboard />
    </>
  );
}
