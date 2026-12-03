/**
 * PDF del ticket (58 u 80 mm) con pdf-lib. Mismo contenido que la versión
 * impresa. Se usa desde la ruta /api/facturas/[id]/pdf.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from "pdf-lib";
import { formatDateTime } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { formatPhone } from "@/lib/format/phone";
import type { TicketData } from "./ticket-data";
import { PAYMENT_METHODS, qtyLabel } from "./ticket-math";

const MM = 72 / 25.4;

// Helvetica estándar solo codifica WinAnsi: se quitan los caracteres que no caben.
const clean = (s: string) => s.replace(/[^\x20-\x7E\xA0-\xFF]/g, "");

type Op =
  | { t: "text"; text: string; align: "left" | "center"; bold?: boolean; size?: number }
  | { t: "row"; left: string; right: string; bold?: boolean; size?: number }
  | { t: "rule" }
  | { t: "gap"; h: number }
  | { t: "image"; image: PDFImage; w: number; h: number };

function buildOps(data: TicketData, logo: PDFImage | null, maxLogoW: number): Op[] {
  const { invoice: inv, items, payments, settings } = data;
  const money = (v: number | string) => formatMoney(v, settings.currency_symbol);
  const ops: Op[] = [];
  if (logo) {
    const scale = Math.min(maxLogoW / logo.width, 48 / logo.height, 1);
    ops.push({ t: "image", image: logo, w: logo.width * scale, h: logo.height * scale }, { t: "gap", h: 4 });
  }
  ops.push({ t: "text", text: settings.business_name.toUpperCase(), align: "center", bold: true, size: 10 });
  if (settings.rnc) ops.push({ t: "text", text: `RNC: ${settings.rnc}`, align: "center" });
  if (settings.address) ops.push({ t: "text", text: settings.address, align: "center" });
  const phone = settings.phone ?? settings.whatsapp_number;
  if (phone) ops.push({ t: "text", text: `Tel.: ${formatPhone(phone)}`, align: "center" });
  ops.push({ t: "rule" });
  ops.push({
    t: "text",
    text: `${inv.status === "voided" ? "FACTURA ANULADA" : "FACTURA"} ${inv.code}`,
    align: "center",
    bold: true,
  });
  ops.push({ t: "text", text: "Comprobante interno, sin valor fiscal", align: "center", size: 7 });
  ops.push({ t: "rule" });
  ops.push({ t: "row", left: "Fecha", right: formatDateTime(inv.created_at, settings.timezone) });
  ops.push({ t: "row", left: "Cajero", right: data.cashierName });
  ops.push({ t: "row", left: "Cliente", right: inv.customer_name });
  if (inv.customer_rnc) ops.push({ t: "row", left: "RNC/Céd.", right: inv.customer_rnc });
  if (inv.price_list === "wholesale") ops.push({ t: "row", left: "Precio", right: "Mayorista" });
  ops.push({ t: "rule" });

  for (const it of items) {
    ops.push({ t: "text", text: it.product_name, align: "left", bold: true });
    ops.push({ t: "text", text: it.variant_label, align: "left" });
    ops.push({
      t: "row",
      left: `${qtyLabel(it.sale_unit, it.quantity)} × ${money(it.unit_price)}`,
      right: money(Number(it.line_total) + Number(it.discount)),
    });
    if (Number(it.discount) > 0) ops.push({ t: "row", left: "  Descuento", right: `-${money(it.discount)}` });
    if (Number(it.returned_quantity) > 0) {
      ops.push({
        t: "text",
        text: `Devuelto: ${qtyLabel(it.sale_unit, it.returned_quantity)}`,
        align: "left",
        size: 7,
      });
    }
    ops.push({ t: "gap", h: 3 });
  }
  ops.push({ t: "rule" });

  const discounts = Number(inv.line_discount_total) + Number(inv.invoice_discount);
  ops.push({ t: "row", left: "Subtotal", right: money(Number(inv.subtotal) + Number(inv.line_discount_total)) });
  if (discounts > 0) ops.push({ t: "row", left: "Descuentos", right: `-${money(discounts)}` });
  if (Number(inv.shipping_cost) > 0) ops.push({ t: "row", left: "Envío", right: money(inv.shipping_cost) });
  ops.push({
    t: "row",
    left: `ITBIS ${Number(inv.tax_rate)}%${inv.prices_include_tax ? " (incluido)" : ""}`,
    right: money(inv.tax_total),
  });
  ops.push({ t: "row", left: "TOTAL", right: money(inv.total), bold: true, size: 11 });
  ops.push({ t: "rule" });
  for (const p of payments) {
    ops.push({
      t: "row",
      left: `${p.kind === "refund" ? "Reembolso " : ""}${PAYMENT_METHODS[p.method]}${p.reference ? ` (${p.reference})` : ""}`,
      right: money(p.method === "cash" && p.tendered ? p.tendered : p.amount),
    });
  }
  if (Number(inv.change_given) > 0) ops.push({ t: "row", left: "Vuelto", right: money(inv.change_given) });
  if (Number(inv.refunded_total) > 0 && inv.status !== "voided") {
    ops.push({ t: "row", left: "Devuelto", right: `-${money(inv.refunded_total)}` });
  }
  if (Number(inv.balance) > 0) {
    ops.push({ t: "row", left: "Pendiente (crédito)", right: money(inv.balance), bold: true });
  }
  if (inv.status === "voided" && inv.void_reason) {
    ops.push({ t: "text", text: `Motivo de anulación: ${inv.void_reason}`, align: "left" });
  }
  ops.push({ t: "rule" });
  if (settings.ticket_footer) ops.push({ t: "text", text: settings.ticket_footer, align: "center" });
  if (settings.slogan && !settings.ticket_footer?.includes(settings.slogan))
    ops.push({ t: "text", text: settings.slogan, align: "center" });
  return ops;
}

function wrap(text: string, font: PDFFont, size: number, max: number): string[] {
  const words = clean(text).split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= max || !line) line = next;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

/** Descarga el logo si es PNG o JPG (pdf-lib no lee WebP ni SVG). */
export async function fetchLogo(url: string | null): Promise<{ bytes: Uint8Array; type: "png" | "jpg" } | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "";
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (type.includes("png")) return { bytes, type: "png" };
    if (type.includes("jpeg") || type.includes("jpg")) return { bytes, type: "jpg" };
  } catch {
    // Sin logo si no se puede descargar.
  }
  return null;
}

/** Genera el PDF. `logo` opcional (PNG o JPG). */
export async function renderTicketPdf(
  data: TicketData,
  widthMm: 58 | 80,
  logo?: { bytes: Uint8Array; type: "png" | "jpg" } | null,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Factura ${data.invoice.code}`);
  pdf.setAuthor(clean(data.settings.business_name));
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let logoImage: PDFImage | null = null;
  if (logo) {
    try {
      logoImage = logo.type === "png" ? await pdf.embedPng(logo.bytes) : await pdf.embedJpg(logo.bytes);
    } catch {
      logoImage = null; // formato dañado: sin logo
    }
  }
  const pageW = widthMm * MM;
  const margin = 3 * MM;
  const inner = pageW - margin * 2;
  const base = widthMm === 58 ? 7 : 8;

  const ops = buildOps(data, logoImage, inner * 0.6);

  // Primero se mide la altura total; luego se dibuja de arriba hacia abajo.
  const heightOf = (op: Op): number => {
    switch (op.t) {
      case "gap":
        return op.h;
      case "rule":
        return 8;
      case "image":
        return op.h;
      case "text": {
        const size = op.size ?? base;
        return wrap(op.text, op.bold ? bold : regular, size, inner).length * size * 1.3;
      }
      case "row":
        return (op.size ?? base) * 1.35;
    }
  };
  const pageH = ops.reduce((h, op) => h + heightOf(op), 0) + margin * 2;
  const page = pdf.addPage([pageW, pageH]);
  const black = rgb(0, 0, 0);
  let y = pageH - margin;

  for (const op of ops) {
    if (op.t === "gap") {
      y -= op.h;
    } else if (op.t === "rule") {
      y -= 4;
      for (let x = margin; x < pageW - margin; x += 4) {
        page.drawLine({
          start: { x, y },
          end: { x: Math.min(x + 2, pageW - margin), y },
          thickness: 0.5,
          color: black,
        });
      }
      y -= 4;
    } else if (op.t === "image") {
      y -= op.h;
      page.drawImage(op.image, { x: (pageW - op.w) / 2, y, width: op.w, height: op.h });
    } else if (op.t === "text") {
      const size = op.size ?? base;
      const font = op.bold ? bold : regular;
      for (const line of wrap(op.text, font, size, inner)) {
        y -= size * 1.3;
        const w = font.widthOfTextAtSize(line, size);
        page.drawText(line, {
          x: op.align === "center" ? (pageW - w) / 2 : margin,
          y: y + size * 0.25,
          size,
          font,
          color: black,
        });
      }
    } else {
      const size = op.size ?? base;
      const font = op.bold ? bold : regular;
      y -= size * 1.35;
      const right = clean(op.right);
      const rw = font.widthOfTextAtSize(right, size);
      let left = clean(op.left);
      while (left.length > 1 && font.widthOfTextAtSize(left, size) > inner - rw - 4) left = left.slice(0, -1);
      page.drawText(left, { x: margin, y: y + size * 0.25, size, font, color: black });
      page.drawText(right, { x: pageW - margin - rw, y: y + size * 0.25, size, font, color: black });
    }
  }

  return pdf.save();
}
