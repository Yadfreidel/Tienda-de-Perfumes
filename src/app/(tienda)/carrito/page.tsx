import type { Metadata } from "next";
import { Checkout } from "@/features/pedidos/checkout";
import { azulEnabled } from "@/features/pedidos/azul";
import { getStoreSettings } from "@/features/tienda/data";

export const metadata: Metadata = { title: "Carrito y pedido", robots: { index: false } };

export default async function CartPage() {
  const settings = await getStoreSettings();
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-6 font-heading text-3xl tracking-wider">Finalizar pedido</h1>
      <Checkout
        cardEnabled={settings.currency_code === "DOP" && azulEnabled()}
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
    </div>
  );
}
