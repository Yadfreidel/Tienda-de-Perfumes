import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadTicket } from "@/features/pos/ticket-data";
import { TicketToolbar } from "@/features/pos/ticket-toolbar";
import { TicketView } from "@/features/pos/ticket-view";
import { requireAnyPermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Ticket", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Ticket({ params, searchParams }: PageProps<"/ticket/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  await requireAnyPermission(["usar_pos", "ver_reportes"], `/ticket/${id}`);
  const data = await loadTicket(id);
  if (!data) notFound();
  const width = sp.w === "58" ? 58 : sp.w === "80" ? 80 : data.settings.ticket_width;
  return (
    <>
      {/* La hoja de impresión mide lo que mide el papel; sin márgenes del navegador. */}
      <style>{`@page { size: ${width}mm auto; margin: 0; } @media print { html, body { background: #fff !important; } }`}</style>
      <TicketToolbar id={id} code={data.invoice.code} width={width} autoPrint={sp.print === "1"} />
      <div className="min-h-dvh bg-neutral-200 py-6 print:bg-white print:py-0">
        <TicketView data={data} width={width} />
      </div>
    </>
  );
}

export default function TicketPage(props: PageProps<"/ticket/[id]">) {
  return (
    <Suspense>
      <Ticket {...props} />
    </Suspense>
  );
}
