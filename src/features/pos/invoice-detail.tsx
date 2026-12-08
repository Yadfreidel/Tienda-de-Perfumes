"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, HandCoins, Loader2, Printer, Share2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { usePanel } from "@/features/panel/panel-providers";
import { can } from "@/lib/permissions/access";
import { formatDateTime } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { formatPhone } from "@/lib/format/phone";
import { addInvoicePayment, returnInvoiceItems, voidInvoice } from "./actions";
import { InvoiceStatusBadge } from "./invoice-status";
import { fetchInvoice, type InvoiceDetail as Detail } from "./queries";
import { OrderPayments } from "@/features/pedidos/order-payments";
import { shareInvoicePdf } from "./share";
import { PAYMENT_METHODS, type PaymentMethod } from "./ticket-math";

const num = (v: string) => {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const qty = (unit: string, q: number | string) => (unit === "ml" ? `${Number(q)} ml` : String(Number(q)));

export function InvoiceDetail({ id }: { id: string }) {
  const { access, currencySymbol } = usePanel();
  const queryClient = useQueryClient();
  const seeCosts = can(access, "ver_costos");
  const { data, isLoading, error } = useQuery({ queryKey: ["invoice", id], queryFn: () => fetchInvoice(id, seeCosts) });
  const [dialog, setDialog] = useState<"abono" | "return" | "void" | null>(null);
  const money = (v: number | string | null | undefined) => formatMoney(v ?? 0, currencySymbol);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["invoice", id] });
    void queryClient.invalidateQueries({ queryKey: ["invoices"] });
    void queryClient.invalidateQueries({ queryKey: ["pos-session"] });
  };

  if (isLoading) return <Skeleton className="h-96 rounded-xl" />;
  if (error) return <p className="text-destructive">{(error as Error).message}</p>;
  if (!data) return <p className="text-muted-foreground">Factura no encontrada.</p>;

  const { invoice: inv, items, payments, notes, margin, itemMargins } = data;
  const issued = inv.status === "issued";
  const cashier = inv.cashier as { full_name: string | null; email: string | null } | null;
  const order = inv.orders as { number: string } | null;
  const canReturn = issued && can(access, "anular_facturas") && items.some((i) => i.returned_quantity < i.quantity);
  const canVoid = issued && can(access, "anular_facturas") && notes.length === 0;
  const discounts = Number(inv.line_discount_total) + Number(inv.invoice_discount);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="font-heading text-2xl">{inv.code}</h2>
        <InvoiceStatusBadge invoice={inv} />
        <div className="ml-auto flex flex-wrap gap-2">
          <Button asChild variant="outline" className="min-h-11 gap-2">
            <a href={`/ticket/${inv.id}?print=1`} target="_blank" rel="noopener">
              <Printer className="size-4" /> Imprimir
            </a>
          </Button>
          <Button
            variant="outline"
            className="min-h-11 gap-2"
            onClick={() => void shareInvoicePdf(inv.id, inv.code, inv.customer_phone)}
          >
            <Share2 className="size-4" /> PDF / WhatsApp
          </Button>
          {issued && Number(inv.balance) > 0 && can(access, "usar_pos") && (
            <Button className="min-h-11 gap-2" onClick={() => setDialog("abono")}>
              <HandCoins className="size-4" /> Abonar
            </Button>
          )}
          {canReturn && (
            <Button variant="outline" className="min-h-11 gap-2" onClick={() => setDialog("return")}>
              <Undo2 className="size-4" /> Devolución
            </Button>
          )}
          {canVoid && (
            <Button variant="outline" className="min-h-11 gap-2 text-destructive" onClick={() => setDialog("void")}>
              <Ban className="size-4" /> Anular
            </Button>
          )}
        </div>
      </header>

      {inv.order_id && <OrderPayments orderId={inv.order_id} showInvoice={false} />}

      <section className="grid gap-3 rounded-xl border bg-card p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Info label="Fecha" value={formatDateTime(inv.created_at)} />
        <Info label="Cajero" value={cashier?.full_name ?? cashier?.email ?? ""} />
        <Info
          label="Cliente"
          value={`${inv.customer_name}${inv.customer_phone ? ` · ${formatPhone(inv.customer_phone)}` : ""}`}
        />
        <Info label="Precio" value={inv.price_list === "wholesale" ? "Mayorista" : "Detalle"} />
        {inv.customer_rnc && <Info label="RNC / cédula" value={inv.customer_rnc} />}
        {order && <Info label="Pedido" value={order.number} />}
        {inv.discount_reason && <Info label="Motivo del descuento" value={inv.discount_reason} />}
        {inv.status === "voided" && (
          <Info label="Anulada" value={`${formatDateTime(inv.voided_at!)} · ${inv.void_reason ?? ""}`} />
        )}
      </section>

      <section className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="p-3 font-medium">Producto</th>
              <th className="p-3 text-right font-medium">Cant.</th>
              <th className="p-3 text-right font-medium">Precio</th>
              <th className="p-3 text-right font-medium">Desc.</th>
              <th className="p-3 text-right font-medium">Importe</th>
              {seeCosts && <th className="p-3 text-right font-medium">Costo PEPS</th>}
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.map((it) => {
              const m = itemMargins.get(it.id);
              return (
                <tr key={it.id}>
                  <td className="p-3">
                    <p className="font-medium">{it.product_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {it.variant_label} · {it.sku}
                      {Number(it.returned_quantity) > 0 && ` · devuelto ${qty(it.sale_unit, it.returned_quantity)}`}
                    </p>
                  </td>
                  <td className="p-3 text-right tabular-nums">{qty(it.sale_unit, it.quantity)}</td>
                  <td className="p-3 text-right tabular-nums">{money(it.unit_price)}</td>
                  <td className="p-3 text-right tabular-nums">{Number(it.discount) > 0 ? money(it.discount) : ""}</td>
                  <td className="p-3 text-right font-medium tabular-nums">{money(it.line_total)}</td>
                  {seeCosts && <td className="p-3 text-right text-muted-foreground tabular-nums">{money(m?.cost)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-4">
          <h3 className="mb-2 font-medium">Totales</h3>
          <dl className="grid gap-1 text-sm">
            <Line label="Subtotal" value={money(Number(inv.subtotal) + Number(inv.line_discount_total))} />
            {discounts > 0 && <Line label="Descuentos" value={`-${money(discounts)}`} />}
            {Number(inv.shipping_cost) > 0 && <Line label="Envío" value={money(inv.shipping_cost)} />}
            <Line
              label={`ITBIS ${Number(inv.tax_rate)}%${inv.prices_include_tax ? " (incluido)" : ""}`}
              value={money(inv.tax_total)}
            />
            <Line label="Total" value={money(inv.total)} strong />
            <Line label="Pagado" value={money(inv.paid_total)} />
            {Number(inv.refunded_total) > 0 && <Line label="Devuelto" value={money(inv.refunded_total)} />}
            {Number(inv.change_given) > 0 && <Line label="Vuelto entregado" value={money(inv.change_given)} />}
            {Number(inv.balance) > 0 && <Line label="Saldo pendiente" value={money(inv.balance)} strong />}
          </dl>
          {seeCosts && margin && (
            <dl className="mt-3 grid gap-1 border-t pt-3 text-sm">
              <Line label="Venta neta (sin ITBIS ni envío)" value={money(margin.net_sales)} />
              <Line label="Costo de los lotes (PEPS)" value={money(margin.cost)} />
              <Line
                label="Ganancia"
                value={`${money(margin.profit)}${margin.margin_pct !== null ? ` · ${Number(margin.margin_pct)}%` : ""}`}
                strong
              />
            </dl>
          )}
        </section>

        <section className="rounded-xl border bg-card p-4">
          <h3 className="mb-2 font-medium">Pagos</h3>
          {payments.length === 0 && <p className="text-sm text-muted-foreground">Sin pagos (venta a crédito).</p>}
          <ul className="grid gap-1 text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex justify-between gap-3">
                <span>
                  {p.kind === "refund" ? "Reembolso · " : ""}
                  {PAYMENT_METHODS[p.method]}
                  {p.reference ? ` (${p.reference})` : ""}
                  <span className="block text-xs text-muted-foreground">{formatDateTime(p.created_at)}</span>
                </span>
                <span className="tabular-nums">{money(p.amount)}</span>
              </li>
            ))}
          </ul>
          {notes.length > 0 && (
            <>
              <h3 className="mt-4 mb-2 font-medium">Notas de devolución</h3>
              <ul className="grid gap-2 text-sm">
                {notes.map((n) => (
                  <li key={n.id} className="rounded-md bg-muted p-2">
                    <p className="flex justify-between">
                      <span className="font-medium">{n.code}</span>
                      <span className="tabular-nums">{money(n.total)}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(n.created_at)} · {n.reason}
                      {Number(n.applied_to_balance) > 0 && ` · rebajó saldo ${money(n.applied_to_balance)}`}
                      {Number(n.refund_amount) > 0 &&
                        ` · reembolso ${money(n.refund_amount)} en ${PAYMENT_METHODS[n.refund_method as PaymentMethod]?.toLowerCase()}`}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <Link href="/pos/facturas" className="text-sm underline">
        Volver a facturas
      </Link>

      {dialog === "abono" && (
        <AbonoDialog data={data} currencySymbol={currencySymbol} onClose={() => setDialog(null)} onDone={refresh} />
      )}
      {dialog === "return" && (
        <ReturnDialog data={data} currencySymbol={currencySymbol} onClose={() => setDialog(null)} onDone={refresh} />
      )}
      {dialog === "void" && (
        <VoidDialog data={data} currencySymbol={currencySymbol} onClose={() => setDialog(null)} onDone={refresh} />
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p>{value}</p>
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? "text-base font-semibold" : ""}`}>
      <dt className={strong ? "" : "text-muted-foreground"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

type DialogProps = { data: Detail; currencySymbol: string; onClose: () => void; onDone: () => void };

export function MethodSelect({ value, onChange }: { value: PaymentMethod; onChange: (m: PaymentMethod) => void }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as PaymentMethod)}>
      <SelectTrigger className="h-11 w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(PAYMENT_METHODS).map(([k, label]) => (
          <SelectItem key={k} value={k}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function AbonoDialog({ data, currencySymbol, onClose, onDone }: DialogProps) {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [amount, setAmount] = useState(String(Number(data.invoice.balance)));
  const [reference, setReference] = useState("");
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Abono a {data.invoice.code}</DialogTitle>
          <DialogDescription>Saldo pendiente {formatMoney(data.invoice.balance, currencySymbol)}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <MethodSelect value={method} onChange={setMethod} />
          <div className="grid gap-1.5">
            <Label htmlFor="abono-amount">Monto</Label>
            <Input
              id="abono-amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              className="h-11 tabular-nums"
            />
          </div>
          {method !== "cash" && (
            <Input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Referencia (opcional)"
              className="h-11"
            />
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" className="min-h-11" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            className="min-h-11"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await addInvoicePayment({
                  invoice_id: data.invoice.id,
                  method,
                  amount: num(amount),
                  reference,
                });
                if (!r.ok) {
                  toast.error(r.error);
                  return;
                }
                toast.success(
                  r.data.balance > 0
                    ? `Abono registrado. Queda ${formatMoney(r.data.balance, currencySymbol)}`
                    : "Factura saldada",
                );
                onDone();
                onClose();
              })
            }
          >
            {pending && <Loader2 className="size-4 animate-spin" />} Registrar abono
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReturnDialog({ data, currencySymbol, onClose, onDone }: DialogProps) {
  const open = data.items.filter((i) => Number(i.returned_quantity) < Number(i.quantity));
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<PaymentMethod>(
    (data.payments.find((p) => p.kind === "payment")?.method as PaymentMethod | undefined) ?? "cash",
  );
  const [pending, start] = useTransition();
  const inv = data.invoice;
  const factor = Number(inv.subtotal) > 0 ? (Number(inv.total) - Number(inv.shipping_cost)) / Number(inv.subtotal) : 0;
  const estimate = open.reduce((s, it) => {
    const q = Math.min(num(qtys[it.id] ?? "0"), Number(it.quantity) - Number(it.returned_quantity));
    return s + (q > 0 ? (Number(it.line_total) * q * factor) / Number(it.quantity) : 0);
  }, 0);
  const fromBalance = Math.min(Number(inv.balance), estimate);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Devolución de {inv.code}</DialogTitle>
          <DialogDescription>
            Lo devuelto vuelve al mismo lote de donde salió. Se genera una nota de devolución.
          </DialogDescription>
        </DialogHeader>
        <ul className="grid gap-2">
          {open.map((it) => {
            const max = Number(it.quantity) - Number(it.returned_quantity);
            return (
              <li key={it.id} className="flex items-center gap-3 rounded-lg border p-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{it.product_name}</span>
                  <span className="text-xs text-muted-foreground">
                    {it.variant_label} · puede devolver {qty(it.sale_unit, max)}
                  </span>
                </span>
                <Input
                  value={qtys[it.id] ?? ""}
                  onChange={(e) => setQtys((q) => ({ ...q, [it.id]: e.target.value }))}
                  inputMode={it.sale_unit === "ml" ? "decimal" : "numeric"}
                  placeholder="0"
                  className="h-11 w-20 text-center tabular-nums"
                  aria-label={`Cantidad a devolver de ${it.product_name}`}
                />
              </li>
            );
          })}
        </ul>
        <div className="grid gap-1.5">
          <Label htmlFor="ret-reason">Motivo</Label>
          <Textarea id="ret-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
        </div>
        {estimate - fromBalance > 0 && (
          <div className="grid gap-1.5">
            <Label>Reembolsar en</Label>
            <MethodSelect value={method} onChange={setMethod} />
          </div>
        )}
        <p className="rounded-md bg-muted p-2 text-sm">
          Aproximado: {formatMoney(estimate, currencySymbol)}
          {fromBalance > 0 && ` · rebaja saldo ${formatMoney(fromBalance, currencySymbol)}`}
          {estimate - fromBalance > 0 && ` · reembolso ${formatMoney(estimate - fromBalance, currencySymbol)}`}
        </p>
        <DialogFooter>
          <Button variant="ghost" className="min-h-11" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            className="min-h-11"
            disabled={pending || estimate <= 0 || reason.trim().length < 3}
            onClick={() =>
              start(async () => {
                const r = await returnInvoiceItems({
                  invoice_id: inv.id,
                  reason,
                  refund_method: method,
                  items: open.map((it) => ({ invoice_item_id: it.id, quantity: num(qtys[it.id] ?? "0") })),
                });
                if (!r.ok) {
                  toast.error(r.error);
                  return;
                }
                toast.success(`Nota ${r.data.code} registrada por ${formatMoney(r.data.total, currencySymbol)}`);
                onDone();
                onClose();
              })
            }
          >
            {pending && <Loader2 className="size-4 animate-spin" />} Registrar devolución
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function VoidDialog({ data, currencySymbol, onClose, onDone }: DialogProps) {
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const paid = Number(data.invoice.paid_total);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Anular {data.invoice.code}</DialogTitle>
          <DialogDescription>
            La factura no se borra: queda anulada, todo vuelve a su lote original
            {paid > 0 ? ` y se reembolsan ${formatMoney(paid, currencySymbol)}` : ""}. Queda registrado quién la anuló.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="void-reason">Motivo</Label>
          <Textarea id="void-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
        </div>
        <DialogFooter>
          <Button variant="ghost" className="min-h-11" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            className="min-h-11"
            disabled={pending || reason.trim().length < 3}
            onClick={() =>
              start(async () => {
                const r = await voidInvoice({ invoice_id: data.invoice.id, reason });
                if (!r.ok) {
                  toast.error(r.error);
                  return;
                }
                toast.success(`Factura ${data.invoice.code} anulada`);
                onDone();
                onClose();
              })
            }
          >
            {pending && <Loader2 className="size-4 animate-spin" />} Anular factura
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
