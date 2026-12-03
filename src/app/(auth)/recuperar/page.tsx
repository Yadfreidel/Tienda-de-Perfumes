import type { Metadata } from "next";
import { ResetRequestForm } from "@/features/auth/forms";

export const metadata: Metadata = { title: "Recuperar contraseña", robots: { index: false } };

export default function ResetPage() {
  return (
    <div className="flex flex-col gap-6 rounded-2xl border bg-card p-6">
      <h1 className="text-center font-heading text-2xl tracking-wider">Recuperar contraseña</h1>
      <ResetRequestForm />
    </div>
  );
}
