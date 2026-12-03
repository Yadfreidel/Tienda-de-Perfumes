"use client";

import { toast } from "sonner";
import { toWhatsAppNumber } from "@/lib/format/phone";

/**
 * Comparte el PDF del ticket. En el celular abre el menú de compartir (WhatsApp
 * incluido) con el archivo; en la PC lo descarga y, si hay teléfono, abre WhatsApp
 * con un mensaje para adjuntarlo.
 */
export async function shareInvoicePdf(id: string, code: string, phone?: string | null) {
  try {
    const res = await fetch(`/api/facturas/${id}/pdf`);
    if (!res.ok) throw new Error(res.status === 404 ? "Factura no encontrada" : "No se pudo generar el PDF");
    const blob = await res.blob();
    const file = new File([blob], `${code}.pdf`, { type: "application/pdf" });
    if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: `Factura ${code}` });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${code}.pdf`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    if (phone) {
      const text = `Hola, le enviamos su factura ${code}. ¡Gracias por su compra!`;
      window.open(`https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
      toast.info("PDF descargado: adjúntalo en el chat de WhatsApp");
    } else {
      toast.success("PDF descargado");
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return; // el usuario cerró el menú de compartir
    toast.error((e as Error).message);
  }
}
