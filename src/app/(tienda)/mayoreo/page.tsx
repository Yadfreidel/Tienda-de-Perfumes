import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BadgePercent, Boxes, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { canBuyWholesale, getWholesaleCatalog } from "@/features/mayoreo/data";
import { WholesaleCatalog } from "@/features/mayoreo/wholesale-catalog";
import { getStoreSettings } from "@/features/tienda/data";
import { getAccess } from "@/lib/permissions/server";

export const metadata: Metadata = {
  title: "Mayoreo",
  description: "Precios por volumen para tiendas y revendedores. Solicita tu cuenta mayorista.",
};

async function WholesaleGuard() {
  const [access, settings] = await Promise.all([getAccess(), getStoreSettings()]);
  const eligible = canBuyWholesale(access, settings);
  const products = eligible ? await getWholesaleCatalog() : [];
  return (
    <>
      <div className="mb-5 rounded-xl border bg-card p-4">
        <p className="font-medium">Pedido mínimo de {settings.wholesale_min_qty} unidades</p>
        <p className="text-sm text-muted-foreground">
          Puedes combinar productos. Las escalas se aplican según el total de unidades del pedido.
        </p>
      </div>
      {eligible ? (
        <WholesaleCatalog
          products={products}
          currencySymbol={settings.currency_symbol}
          minQty={settings.wholesale_min_qty}
        />
      ) : (
        <Landing loggedIn={Boolean(access.userId)} />
      )}
    </>
  );
}

function Landing({ loggedIn }: { loggedIn: boolean }) {
  const perks = [
    { icon: BadgePercent, title: "Precios por volumen", text: "Mientras más unidades, menor el precio por frasco." },
    { icon: Boxes, title: "Mezcla productos", text: "La escala se calcula con el total del pedido." },
    { icon: Truck, title: "Crédito para clientes frecuentes", text: "Pago a plazo según tu historial." },
  ];
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-2xl text-muted-foreground">
        Si tienes una tienda, vendes en línea o revendes perfumes, solicita tu cuenta mayorista. Revisamos cada
        solicitud y te avisamos por WhatsApp.
      </p>
      <ul className="grid gap-3 sm:grid-cols-3">
        {perks.map((p) => (
          <li key={p.title} className="rounded-xl border bg-card p-4">
            <p.icon className="mb-2 size-5 text-primary" aria-hidden />
            <p className="font-medium">{p.title}</p>
            <p className="text-sm text-muted-foreground">{p.text}</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button asChild className="min-h-11">
          <Link href="/mayoreo/solicitud">Solicitar cuenta mayorista</Link>
        </Button>
        {!loggedIn && (
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/ingresar?next=/mayoreo">Ya soy mayorista: ingresar</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

export default function WholesalePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-4 font-heading text-3xl tracking-wider">Mayoreo</h1>
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <WholesaleGuard />
      </Suspense>
    </div>
  );
}
