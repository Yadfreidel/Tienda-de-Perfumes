import { Badge } from "@/components/ui/badge";

type Inv = { status: string; balance: number | string; refunded_total: number | string };

/** Estado legible de una factura: anulada, con saldo, con devolución o pagada. */
export function InvoiceStatusBadge({ invoice }: { invoice: Inv }) {
  if (invoice.status === "voided") return <Badge variant="destructive">Anulada</Badge>;
  if (Number(invoice.balance) > 0) return <Badge variant="secondary">Saldo pendiente</Badge>;
  if (Number(invoice.refunded_total) > 0) return <Badge variant="outline">Con devolución</Badge>;
  return <Badge variant="outline">Pagada</Badge>;
}
