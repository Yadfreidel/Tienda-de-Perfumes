/**
 * PDF del ticket para enviarlo por WhatsApp. Solo personal con usar_pos o
 * ver_reportes, y RLS decide si la factura es visible.
 */
import { NextResponse } from "next/server";
import { loadTicket } from "@/features/pos/ticket-data";
import { fetchLogo, renderTicketPdf } from "@/features/pos/ticket-pdf";
import { can } from "@/lib/permissions/access";
import { getAccess } from "@/lib/permissions/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, ctx: RouteContext<"/api/facturas/[id]/pdf">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const access = await getAccess();
  if (!access.userId || !(can(access, "usar_pos") || can(access, "ver_reportes"))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const data = await loadTicket(id);
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const w = new URL(request.url).searchParams.get("w");
  const width = w === "58" ? 58 : w === "80" ? 80 : data.settings.ticket_width;
  const bytes = await renderTicketPdf(data, width, await fetchLogo(data.logoUrl));
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${data.invoice.code}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
