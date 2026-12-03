import type { Metadata } from "next";
import { Suspense } from "react";
import { NewPasswordForm } from "@/features/auth/forms";
import { requireUser } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Cambiar contraseña", robots: { index: false } };

async function Guard() {
  await requireUser("/cuenta/clave");
  return <NewPasswordForm />;
}

export default function ChangePasswordPage() {
  return (
    <div className="mx-auto max-w-sm px-4 py-8">
      <h1 className="mb-6 font-heading text-2xl tracking-wider">Cambiar contraseña</h1>
      <Suspense fallback={<div className="h-40" />}>
        <Guard />
      </Suspense>
    </div>
  );
}
