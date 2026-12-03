import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PosScreen } from "@/features/pos/pos-screen";
import { getStoreSettings } from "@/features/tienda/data";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Punto de venta" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Guard({ searchParams }: { searchParams: PageProps<"/pos">["searchParams"] }) {
  await requirePermission("usar_pos", "/pos");
  const [settings, sp] = await Promise.all([getStoreSettings(), searchParams]);
  const pedido = typeof sp.pedido === "string" && UUID.test(sp.pedido) ? sp.pedido : null;
  return (
    <PosScreen
      settings={{ taxRate: settings.tax_rate, pricesIncludeTax: settings.prices_include_tax }}
      orderId={pedido}
    />
  );
}

export default function PosPage({ searchParams }: PageProps<"/pos">) {
  return (
    <>
      <h1 className="sr-only">Punto de venta</h1>
      <Suspense fallback={<Skeleton className="h-[70dvh] rounded-xl" />}>
        <Guard searchParams={searchParams} />
      </Suspense>
    </>
  );
}
