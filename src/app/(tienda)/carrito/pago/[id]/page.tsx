import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { azulStatus } from "@/features/pedidos/azul";
import { AzulCartResult } from "@/features/pedidos/azul-cart-result";

export const metadata: Metadata = {
  title: "Resultado del pago",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function PaymentResult({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const attempt = await azulStatus(id).catch(() => null);
  const title = {
    paid: "Pago confirmado",
    declined: "Pago rechazado",
    cancelled: "Pago cancelado",
    pending: "Estamos verificando tu pago",
  }[attempt?.status ?? "pending"];

  return (
    <section className="mx-auto flex max-w-lg flex-col items-center gap-5 px-4 py-16 text-center">
      <h1 className="font-heading text-2xl">{title}</h1>
      {attempt && <p>Pedido {attempt.number}</p>}
      {attempt && attempt.status !== "pending" && <AzulCartResult id={id} paid={attempt.status === "paid"} />}
      <Button asChild>
        <Link href={attempt?.status === "paid" ? "/catalogo" : "/carrito"}>
          {attempt?.status === "paid" ? "Seguir comprando" : "Volver al carrito"}
        </Link>
      </Button>
    </section>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="py-16 text-center">Estamos verificando tu pago</p>}>
      <PaymentResult params={params} />
    </Suspense>
  );
}
