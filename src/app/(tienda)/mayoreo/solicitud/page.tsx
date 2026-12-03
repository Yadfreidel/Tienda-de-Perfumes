import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApplicationForm } from "@/features/mayoreo/application-form";
import { getMyApplication } from "@/features/mayoreo/data";
import { formatDateTime } from "@/lib/format/datetime";
import { requireUser } from "@/lib/permissions/server";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Solicitud mayorista", robots: { index: false } };

async function ApplicationGuard() {
  const access = await requireUser("/mayoreo/solicitud");
  if (access.roles.includes("wholesale")) {
    return (
      <div className="grid gap-3 rounded-xl border bg-card p-5">
        <p>Tu cuenta ya es mayorista.</p>
        <Button asChild className="min-h-11 w-fit">
          <Link href="/mayoreo">Ir al catálogo mayorista</Link>
        </Button>
      </div>
    );
  }
  const supabase = await getServerSupabase();
  const [app, { data: profile }] = await Promise.all([
    getMyApplication(access.userId!),
    supabase.from("profiles").select("full_name, phone").eq("id", access.userId!).maybeSingle(),
  ]);

  if (app?.status === "pending") {
    return (
      <p role="status" className="rounded-xl border bg-card p-5">
        Tu solicitud para <strong>{app.business_name}</strong> está en revisión desde el{" "}
        {formatDateTime(app.created_at)}. Te avisaremos por WhatsApp.
      </p>
    );
  }
  return (
    <div className="grid gap-4">
      {app?.status === "rejected" && (
        <p className="rounded-xl border border-dashed p-4 text-sm">
          Tu solicitud anterior no fue aprobada{app.review_note ? `: ${app.review_note}` : "."} Puedes enviar una nueva.
        </p>
      )}
      <ApplicationForm defaultName={profile?.full_name ?? ""} defaultPhone={profile?.phone ?? ""} />
    </div>
  );
}

export default function ApplicationPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-6 font-heading text-3xl tracking-wider">Solicitar cuenta mayorista</h1>
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <ApplicationGuard />
      </Suspense>
    </div>
  );
}
