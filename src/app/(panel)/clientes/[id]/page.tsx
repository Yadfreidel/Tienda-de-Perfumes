import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { CustomerDetail } from "@/features/clientes/customer-detail";
import { getStoreSettings } from "@/features/tienda/data";
import { requireAnyPermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Cliente" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Guard({ params }: { params: PageProps<"/clientes/[id]">["params"] }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireAnyPermission(["gestionar_clientes", "usar_pos"], `/clientes/${id}`);
  const settings = await getStoreSettings();
  return <CustomerDetail id={id} businessName={settings.business_name} />;
}

export default function CustomerPage({ params }: PageProps<"/clientes/[id]">) {
  return (
    <>
      <Link
        href="/clientes"
        className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Clientes
      </Link>
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Guard params={params} />
      </Suspense>
    </>
  );
}
