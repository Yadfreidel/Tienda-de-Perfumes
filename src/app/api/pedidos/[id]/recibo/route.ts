import { z } from "zod";
import { loadOrderReceipt } from "@/features/whatsapp/order-notices";
import { getServerSupabase } from "@/lib/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404 });
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("order_payment_info", { p_order: id });
  if (error) return new Response(null, { status: error.code === "42501" ? 403 : 503 });
  if (!data || !(data as { receipt?: boolean }).receipt) return new Response(null, { status: 404 });
  const document = await loadOrderReceipt(id);
  if (!document) return new Response(null, { status: 404 });
  return new Response(Buffer.from(document.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="' + document.filename + '"',
      "Cache-Control": "private, no-store",
    },
  });
}
