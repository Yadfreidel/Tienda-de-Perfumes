import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/features/auth/forms";

export const metadata: Metadata = { title: "Ingresar", robots: { index: false } };

async function Form({ searchParams }: { searchParams: PageProps<"/ingresar">["searchParams"] }) {
  const sp = await searchParams;
  const next =
    typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/cuenta";
  return <LoginForm next={next} linkError={sp.error === "enlace"} />;
}

export default function LoginPage({ searchParams }: PageProps<"/ingresar">) {
  return (
    <div className="flex flex-col gap-6 rounded-2xl border bg-card p-6">
      <h1 className="text-center font-heading text-2xl tracking-wider">Ingresar</h1>
      <Suspense fallback={<div className="h-64" />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
