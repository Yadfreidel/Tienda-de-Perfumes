import type { Metadata } from "next";
import { SignUpForm } from "@/features/auth/forms";

export const metadata: Metadata = { title: "Crear cuenta", robots: { index: false } };

export default function SignUpPage() {
  return (
    <div className="flex flex-col gap-6 rounded-2xl border bg-card p-6">
      <div className="text-center">
        <h1 className="font-heading text-2xl tracking-wider">Crear cuenta</h1>
        <p className="mt-1 text-sm text-muted-foreground">Sigue tus pedidos y compra más rápido.</p>
      </div>
      <SignUpForm />
    </div>
  );
}
