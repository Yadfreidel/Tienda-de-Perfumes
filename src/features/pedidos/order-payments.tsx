"use client";

import Link from "next/link";
import { useState, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, ReceiptText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePanel } from "@/features/panel/panel-providers";
import { PAYMENT_METHODS } from "@/features/pos/ticket-math";
import { formatDateTime } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { can } from "@/lib/permissions/access";
import { confirmOrderPayment, retryOrderNotice } from "./order-payment-actions";
import { ORDER_PAYMENT_LABELS } from "./order-payment";
import { fetchOrderPayment } from "./panel-queries";

const noticeLabels: Record<string, string> = {
  pending: "Pendiente",
  preparing: "Pendiente",
  sending: "Confirmación pendiente",
  sent: "Enviado",
  delivered: "Entregado",
  failed: "Fallido",
  uncertain: "Confirmación pendiente",
};

export function OrderPayments({
  orderId,
  delivery,
  allowConfirm = false,
  showInvoice = true,
}: {
  orderId: string;
  delivery?: string;
  allowConfirm?: boolean;
  showInvoice?: boolean;
}) {
  const { access, currencySymbol } = usePanel();
  const client = useQueryClient();
  const [review, setReview] = useState(false);
  const [method, setMethod] = useState<"transfer" | "card" | "cash">("transfer");
  const [reference, setReference] = useState("");
  const guard = useRef(false);
  const key = ["order-payment", orderId];
  const query = useQuery({ queryKey: key, queryFn: () => fetchOrderPayment(orderId), refetchInterval: 5000 });
  const info = query.data;
  const refresh = () => {
    void client.invalidateQueries({ queryKey: key });
    void client.invalidateQueries({ queryKey: ["orders"] });
    void client.invalidateQueries({ queryKey: ["invoice"] });
    void client.invalidateQueries({ queryKey: ["invoices"] });
    void client.invalidateQueries({ queryKey: ["pos-session"] });
  };
  const confirm = useMutation({
    mutationFn: async (amount: number) => {
      const result = await confirmOrderPayment({ orderId, amount, method, reference });
      if (!result.ok) throw new Error(result.error);
      return result.payment;
    },
    onSuccess: (value) => {
      client.setQueryData(key, value);
      setReview(false);
      refresh();
    },
    onSettled: () => {
      guard.current = false;
    },
  });
  const retry = useMutation({
    mutationFn: async (kind: "received" | "paid") => {
      if (!(await retryOrderNotice(orderId, kind)))
        throw new Error("El aviso ya no admite reintento. Actualiza el detalle.");
    },
    onSettled: refresh,
  });

  if (query.isPending)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Consultando el pago…
      </p>
    );
  if (!info)
    return (
      <p className="text-sm text-destructive" role="alert">
        No se pudo consultar el pago.
      </p>
    );

  const isPaid = info.status === "paid";
  const canConfirm = allowConfirm && info.confirmable && can(access, "gestionar_pedidos") && can(access, "usar_pos");
  const money = (amount: number) => formatMoney(amount, currencySymbol);
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-card p-3 sm:p-4" aria-label="Pago y comprobante">
      <div className="grid gap-2 sm:grid-cols-2">
        <div
          className={
            isPaid ? "rounded-lg border border-success/35 bg-success/10 p-2" : "rounded-lg border bg-muted/40 p-2"
          }
        >
          <p className="text-xs text-muted-foreground">Pago</p>
          <p className={isPaid ? "font-semibold text-success" : "font-semibold"}>{ORDER_PAYMENT_LABELS[info.status]}</p>
        </div>
        {delivery && (
          <div className="rounded-lg border bg-muted/40 p-2">
            <p className="text-xs text-muted-foreground">Entrega</p>
            <p className="font-semibold">{delivery}</p>
          </div>
        )}
      </div>
      {info.verified_at && (
        <div className="space-y-1 text-sm">
          <p>
            {info.method ? PAYMENT_METHODS[info.method] : "Pago verificado"} · {money(info.confirmed_amount ?? 0)}
          </p>
          {info.reference && <p className="wrap-anywhere">Referencia: {info.reference}</p>}
          <p className="text-xs text-muted-foreground">
            {formatDateTime(info.verified_at)}
            {info.verified_by ? " · " + info.verified_by : ""}
          </p>
        </div>
      )}
      {canConfirm && !review && (
        <Button className="min-h-11" onClick={() => setReview(true)}>
          Confirmar pago
        </Button>
      )}
      {canConfirm && review && (
        <form
          className="grid gap-3 rounded-lg border bg-background p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (guard.current) return;
            guard.current = true;
            confirm.mutate(info.amount);
          }}
        >
          <h3 className="font-semibold">Revisar pago de {money(info.amount)}</h3>
          <div className="grid gap-1.5">
            <Label htmlFor="manual-payment-method">Método de pago</Label>
            <Select
              value={method}
              onValueChange={(value) => setMethod(value as typeof method)}
              disabled={confirm.isPending}
            >
              <SelectTrigger id="manual-payment-method" className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="transfer">Transferencia bancaria</SelectItem>
                <SelectItem value="card">Tarjeta (cobro externo)</SelectItem>
                {info.invoice_id && <SelectItem value="cash">Efectivo en caja</SelectItem>}
              </SelectContent>
            </Select>
          </div>
          {method !== "cash" && (
            <div className="grid gap-1.5">
              <Label htmlFor="manual-payment-reference">
                {method === "transfer" ? "Referencia de la transferencia" : "Referencia del cobro (opcional)"}
              </Label>
              <Input
                id="manual-payment-reference"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                maxLength={80}
                required={method === "transfer"}
                disabled={confirm.isPending}
                className="h-11"
              />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={confirm.isPending || (method === "transfer" && !reference.trim())}
              className="min-h-11"
            >
              {confirm.isPending && <Loader2 aria-hidden className="animate-spin" />} Registrar pago
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={confirm.isPending}
              onClick={() => setReview(false)}
              className="min-h-11"
            >
              Cancelar
            </Button>
          </div>
          {confirm.error && (
            <p className="text-sm text-destructive" role="alert">
              {confirm.error.message}
            </p>
          )}
        </form>
      )}
      <div className="flex flex-wrap gap-2">
        {showInvoice && info.invoice_id && (can(access, "usar_pos") || can(access, "ver_reportes")) && (
          <Button asChild variant="outline" className="min-h-11">
            <Link href={"/pos/facturas/" + info.invoice_id}>
              <ReceiptText aria-hidden /> Ver factura
            </Link>
          </Button>
        )}
        {info.receipt && (
          <Button asChild variant="outline" className="min-h-11">
            <a href={"/api/pedidos/" + orderId + "/recibo"} target="_blank" rel="noopener noreferrer">
              <ReceiptText aria-hidden /> Ver recibo
            </a>
          </Button>
        )}
      </div>
      <div className="grid gap-2 border-t pt-3 text-sm">
        <h3 className="font-semibold">Notificación por WhatsApp</h3>
        {!info.consent && <p className="text-muted-foreground">El comprador no autorizó avisos automáticos.</p>}
        {(["received", "paid"] as const).map((kind) => {
          const notice = info.notices[kind];
          if (!notice) return null;
          return (
            <div key={kind} className="grid min-w-0 gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span>{kind === "received" ? "Pedido recibido" : "Pago confirmado"}</span>
                <Badge
                  variant="outline"
                  className={notice.state === "delivered" ? "border-success/40 text-success" : ""}
                >
                  {noticeLabels[notice.state] ?? "Pendiente"}
                </Badge>
              </div>
              {notice.error && <p className="text-xs text-muted-foreground">{notice.error}</p>}
              {notice.state === "failed" && can(access, "gestionar_pedidos") && (
                <Button
                  variant="outline"
                  className="min-h-11 w-fit"
                  disabled={retry.isPending}
                  onClick={() => retry.mutate(kind)}
                >
                  Reintentar envío
                </Button>
              )}
            </div>
          );
        })}
        {retry.error && (
          <p role="alert" className="text-destructive">
            {retry.error.message}
          </p>
        )}
      </div>
    </section>
  );
}
