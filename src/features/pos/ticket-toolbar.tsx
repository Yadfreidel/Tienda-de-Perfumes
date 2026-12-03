"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ArrowLeft, Printer, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { shareInvoicePdf } from "./share";

/** Barra de la vista de impresión (no sale en el papel). */
export function TicketToolbar({
  id,
  code,
  width,
  autoPrint,
}: {
  id: string;
  code: string;
  width: 58 | 80;
  autoPrint: boolean;
}) {
  useEffect(() => {
    if (!autoPrint) return;
    const t = window.setTimeout(() => window.print(), 400);
    return () => window.clearTimeout(t);
  }, [autoPrint]);

  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b bg-background p-3 print:hidden">
      <Button asChild variant="ghost" className="min-h-11 gap-2">
        <Link href={`/pos/facturas/${id}`}>
          <ArrowLeft className="size-4" /> Factura
        </Link>
      </Button>
      <div className="ml-auto flex flex-wrap gap-2">
        {([80, 58] as const).map((w) => (
          <Button key={w} asChild variant={w === width ? "default" : "outline"} className="min-h-11">
            <Link href={`/ticket/${id}?w=${w}`} replace>
              {w} mm
            </Link>
          </Button>
        ))}
        <Button variant="outline" className="min-h-11 gap-2" onClick={() => shareInvoicePdf(id, code)}>
          <Share2 className="size-4" /> PDF
        </Button>
        <Button className="min-h-11 gap-2" onClick={() => window.print()}>
          <Printer className="size-4" /> Imprimir
        </Button>
      </div>
    </div>
  );
}
