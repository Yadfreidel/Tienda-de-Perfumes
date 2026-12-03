import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { canBuyWholesale } from "@/features/mayoreo/data";
import { Checkout } from "@/features/pedidos/checkout";
import { getStoreSettings } from "@/features/tienda/data";
import { getAccess } from "@/lib/permissions/server";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Pedido mayorista", robots: { index: false } };

async function OrderGuard() {
  const [access, settings] = await Promise.all([getAccess(), getStoreSettings()]);
  if (!canBuyWholesale(access, settings)) redirect("/mayoreo");
  return (
    <Checkout
      kind="wholesale"
      wholesaleMinQty={settings.wholesale_min_qty}
      settings={{
        currency_symbol: settings.currency_symbol,
        pickup_enabled: settings.pickup_enabled,
        delivery_enabled: settings.delivery_enabled,
        shipping_zones: settings.shipping_zones,
        free_shipping_over: settings.free_shipping_over,
        allow_scheduled_orders: settings.allow_scheduled_orders,
        address: settings.address,
        payment_methods: settings.payment_methods,
      }}
    />
  );
}

export default function WholesaleOrderPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-6 font-heading text-3xl tracking-wider">Pedido mayorista</h1>
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <OrderGuard />
      </Suspense>
    </div>
  );
}
