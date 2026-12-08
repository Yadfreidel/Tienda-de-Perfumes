import type { Metadata } from "next";
import { Dashboard } from "@/features/panel/dashboard";

export const metadata: Metadata = { title: "Inicio" };

export default function PanelHome() {
  return <Dashboard />;
}
