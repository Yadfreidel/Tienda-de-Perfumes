"use client";

import { useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatMoney } from "@/lib/format/money";
import { fetchOrderPayment } from "@/features/pedidos/panel-queries";
import { cn } from "@/lib/utils";
import { createInvoice, type InvoiceCreated } from "./actions";
import { useCustomerCredit } from "./customer-credit";
import { useTicket } from "./store";
import { PAYMENT_METHODS, quickCashAmounts, settle, type PaymentDraft, type PaymentMethod } from "./ticket-math";

type Row = { id: number; method: PaymentMethod; amount: string; reference: string };

const num = (v: string) => {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/** Cobro: pagos mixtos, vuelto y saldo a crédito. Al confirmar, la base factura todo en una transacción. */
export function PaymentDialog({
  total,
  currencySymbol,
  onClose,
  onDone,
}: {
  total: number;
  currencySymbol: string;
  onClose: () => void;
  onDone: (r: InvoiceCreated, phone: string | null) => void;
}) {
  const ticket = useTicket();
  const [rows, setRows] = useState<Row[]>([{ id: 1, method: "cash", amount: String(total), reference: "" }]);
  const [pending, start] = useTransition();
  const money = (v: number) => formatMoney(v, currencySymbol);

  const orderId = ticket.order?.id;
  const orderPayment = useQuery({
    queryKey: ["order-payment", orderId],
    queryFn: () => fetchOrderPayment(orderId!),
    enabled: Boolean(orderId),
    refetchOnMount: "always",
  });
  const payment = orderPayment.data;
  const prepaid = payment?.prepaid && payment.method;
  const drafts: PaymentDraft[] = prepaid
    ? [{ method: prepaid, amount: payment.confirmed_amount ?? 0, reference: payment.reference ?? "" }]
    : rows.map((r) => ({ method: r.method, amount: num(r.amount), reference: r.reference }));
  const unavailable = Boolean(orderId && (!payment || orderPayment.isError || orderPayment.isFetching));
  const prepaidMismatch = Boolean(prepaid && payment.confirmed_amount !== total);
  const s = settle(total, drafts);
  const needsCustomer = s.balance > 0 && !ticket.customer;
  const creditNeedsPhone = s.balance > 0 && ticket.customer && !ticket.customer.id && !ticket.customer.phone;
  const credit = useCustomerCredit(ticket.customer?.id);
  const queryClient = useQueryClient();
  const available = credit.data?.available;
  const overLimit = s.balance > 0 && available !== null && available !== undefined && s.balance > available;
  const cashRow = rows.find((r) => r.method === "cash");
  const dueForCash = Math.max(total - s.nonCash, 0);

  const update = (id: number, patch: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  function confirm() {
    start(async () => {
      const payload = {
        price_list: ticket.priceList,
        customer_id: ticket.customer?.id ?? null,
        customer:
          ticket.customer && !ticket.customer.id
            ? { name: ticket.customer.name, phone: ticket.customer.phone, rnc: ticket.customer.rnc }
            : null,
        order_id: ticket.order?.id ?? null,
        items: ticket.lines.map((l) => ({
          variant_id: l.variant_id,
          sale_unit: l.sale_unit,
          quantity: l.quantity,
          discount: l.discount,
        })),
        invoice_discount: ticket.invoiceDiscount,
        discount_reason: ticket.discountReason,
        shipping_cost: ticket.shippingCost,
        payments: (prepaid ? [] : drafts)
          .filter((d) => d.amount > 0)
          .map((d) => ({ method: d.method, amount: d.amount, reference: d.reference || undefined })),
        notes: ticket.notes,
      };
      const r = await createInvoice(payload);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const phone = ticket.customer?.phone || null;
      void queryClient.invalidateQueries({ queryKey: ["customer-credit"] });
      ticket.clear();
      onDone(r.data, phone);
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cobrar</DialogTitle>
          <DialogDescription>
            Total a pagar <span className="font-semibold text-foreground tabular-nums">{money(total)}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          {unavailable && (
            <p role="status" className="text-sm text-muted-foreground">
              {orderPayment.isError || (!orderPayment.isFetching && !payment)
                ? "No se pudo comprobar el pago del pedido. Vuelve a abrir el cobro."
                : "Consultando el pago del pedido…"}
            </p>
          )}
          {prepaid ? (
            <p className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm">
              Pago ya verificado por {PAYMENT_METHODS[prepaid].toLowerCase()} · {money(payment.confirmed_amount ?? 0)}.
            </p>
          ) : (
            <>
              {rows.map((r) => (
                <div key={r.id} className="grid gap-2 rounded-lg border p-2">
                  <div className="flex gap-2">
                    <Select value={r.method} onValueChange={(v) => update(r.id, { method: v as PaymentMethod })}>
                      <SelectTrigger className="h-11 w-36" aria-label="Método de pago">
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
                    <Input
                      value={r.amount}
                      onChange={(e) => update(r.id, { amount: e.target.value })}
                      onFocus={(e) => e.target.select()}
                      inputMode="decimal"
                      className="h-11 flex-1 text-right text-base tabular-nums"
                      aria-label={`Monto en ${PAYMENT_METHODS[r.method].toLowerCase()}`}
                    />
                    {rows.length > 1 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11"
                        aria-label="Quitar pago"
                        onClick={() => setRows((list) => list.filter((x) => x.id !== r.id))}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                  {r.method !== "cash" && (
                    <Input
                      value={r.reference}
                      onChange={(e) => update(r.id, { reference: e.target.value })}
                      placeholder={
                        r.method === "card" ? "Últimos 4 dígitos o aprobación (opcional)" : "Referencia (opcional)"
                      }
                      className="h-11"
                      maxLength={80}
                    />
                  )}
                </div>
              ))}

              {cashRow && dueForCash > 0 && (
                <div className="flex flex-wrap gap-2" aria-label="Montos rápidos en efectivo">
                  {quickCashAmounts(dueForCash).map((v) => (
                    <Button
                      key={v}
                      variant="outline"
                      className="min-h-11 tabular-nums"
                      onClick={() => update(cashRow.id, { amount: String(v) })}
                    >
                      {money(v)}
                    </Button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="ghost"
                  className="min-h-11 gap-2"
                  onClick={() =>
                    setRows((list) => [
                      ...list,
                      {
                        id: Math.max(...list.map((x) => x.id)) + 1,
                        method: list.some((x) => x.method === "card") ? "transfer" : "card",
                        amount: String(Math.max(total - s.paid, 0) || ""),
                        reference: "",
                      },
                    ])
                  }
                >
                  <Plus className="size-4" /> Otro método
                </Button>
                <Button
                  variant="ghost"
                  className="min-h-11"
                  onClick={() => setRows([{ id: 1, method: "cash", amount: "0", reference: "" }])}
                >
                  Todo a crédito
                </Button>
              </div>
            </>
          )}

          <dl className="grid gap-1 rounded-lg bg-muted p-3 text-sm">
            <div className="flex justify-between">
              <dt>Pagado</dt>
              <dd className="tabular-nums">{money(s.paid)}</dd>
            </div>
            {s.change > 0 && (
              <div className="flex justify-between text-lg font-semibold">
                <dt>Vuelto</dt>
                <dd className="tabular-nums">{money(s.change)}</dd>
              </div>
            )}
            {s.balance > 0 && (
              <div className="flex justify-between font-semibold">
                <dt>Queda a crédito</dt>
                <dd className="tabular-nums">{money(s.balance)}</dd>
              </div>
            )}
          </dl>
          {s.error && <p className="text-sm text-destructive">{s.error}</p>}
          {prepaidMismatch && (
            <p className="text-sm text-destructive">El total debe coincidir con el pago verificado del pedido.</p>
          )}
          {needsCustomer && (
            <p className="text-sm text-destructive">Para dejar saldo a crédito elige o registra un cliente.</p>
          )}
          {overLimit && (
            <p className="text-sm text-destructive" role="alert">
              Excede el crédito disponible del cliente ({money(available!)}).
            </p>
          )}
          {creditNeedsPhone && (
            <p className="text-sm text-destructive">El cliente nuevo necesita teléfono para vender a crédito.</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" className="min-h-11" onClick={onClose} disabled={pending}>
            Volver
          </Button>
          <Button
            className={cn("min-h-12 text-base")}
            disabled={
              pending ||
              unavailable ||
              prepaidMismatch ||
              Boolean(s.error) ||
              needsCustomer ||
              Boolean(creditNeedsPhone) ||
              overLimit
            }
            onClick={confirm}
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            Facturar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
