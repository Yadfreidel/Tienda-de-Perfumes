"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Loader2, ReceiptText, Search } from "lucide-react";
import { toast } from "sonner";
import { WhatsAppIcon } from "@/components/icons/social";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePanel } from "@/features/panel/panel-providers";
import { can } from "@/lib/permissions/access";
import { formatDateTime } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { formatPhone, toWhatsAppNumber } from "@/lib/format/phone";
import {
  fetchOrderDetail,
  fetchOrders,
  ORDERS_PAGE_SIZE,
  updateOrderStatus,
  useOrdersRealtime,
  type OrderRow,
} from "./panel-queries";
import { NEXT_STATUS, ORDER_STATUSES, ORDER_STATUS_LABELS, isOrderStatus, type OrderStatus } from "./status";
import { ORDER_PAYMENT_LABELS } from "./order-payment";
import { OrderPayments } from "./order-payments";

function deliveryStatus(order: OrderRow) {
  if (order.status === "cancelled") return "Cancelada";
  if (order.status === "delivered") return "Entregado";
  if (order.status === "ready" && order.delivery_method === "pickup") return "Listo para retirar";
  return order.delivery_method === "pickup" ? "Retiro pendiente" : "Envío pendiente";
}

function PaymentState({ state }: { state: OrderRow["paymentState"] }) {
  return (
    <span className={state === "paid" ? "text-success" : "text-muted-foreground"}>
      {state ? ORDER_PAYMENT_LABELS[state] : "Por consultar"}
    </span>
  );
}

type Filter = OrderStatus | "all" | "open";

export function OrdersBoard() {
  const { currencySymbol } = usePanel();
  const [filter, setFilter] = useState<Filter>("open");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<OrderRow | null>(null);
  useOrdersRealtime();

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["orders", filter, search, page],
    queryFn: () => fetchOrders({ status: filter, search, page }),
    placeholderData: keepPreviousData,
  });
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / ORDERS_PAGE_SIZE));
  const money = (v: number) => formatMoney(v, currencySymbol);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={["open", "new", "all"].includes(filter) ? filter : "status"}
          onValueChange={(v) => {
            if (v !== "status") {
              setFilter(v as Filter);
              setPage(1);
            }
          }}
        >
          <TabsList>
            <TabsTrigger value="open" className="min-h-9">
              Abiertos
            </TabsTrigger>
            <TabsTrigger value="new" className="min-h-9">
              Nuevos
            </TabsTrigger>
            <TabsTrigger value="all" className="min-h-9">
              Todos
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex gap-2">
          <Select
            value={isOrderStatus(filter) ? filter : ""}
            onValueChange={(v) => {
              setFilter(v as OrderStatus);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-11 w-40" aria-label="Filtrar por estado">
              <SelectValue placeholder="Estado…" />
            </SelectTrigger>
            <SelectContent>
              {ORDER_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {ORDER_STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Número, nombre o teléfono"
              aria-label="Buscar pedidos"
              className="h-11 pl-9"
            />
          </div>
        </div>
      </div>

      {error && <p className="text-destructive">No se pudieron cargar los pedidos: {(error as Error).message}</p>}

      {isLoading ? (
        <div className="grid gap-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : data?.rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No hay pedidos aquí.</p>
      ) : (
        <>
          {/* Tarjetas en celular, tabla en PC */}
          <ul className="grid gap-2 lg:hidden" aria-busy={isFetching}>
            {data?.rows.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => setSelected(o)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-4 text-left hover:border-primary/40"
                >
                  <div className="min-w-0">
                    <p className="font-medium">
                      {o.number} <span className="text-muted-foreground">· {o.customer_name}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(o.created_at)} · {o.delivery_method === "delivery" ? "Envío" : "Retiro"}
                    </p>
                    <p className="text-xs">
                      <PaymentState state={o.paymentState} />
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <OrderStatusBadge status={o.status} />
                    <span className="text-sm tabular-nums">{money(o.total)}</span>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border lg:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Pedido</th>
                  <th className="px-4 py-3 font-medium">Cliente</th>
                  <th className="px-4 py-3 font-medium">Entrega</th>
                  <th className="px-4 py-3 font-medium">Fecha</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                  <th className="px-4 py-3 font-medium">Pago</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {data?.rows.map((o) => (
                  <tr
                    key={o.id}
                    className="cursor-pointer border-t hover:bg-accent/50"
                    onClick={() => setSelected(o)}
                    data-testid="order-row"
                  >
                    <td className="px-4 py-3 font-medium">
                      <button type="button" className="hover:underline" onClick={() => setSelected(o)}>
                        {o.number}
                      </button>
                      {o.scheduled && <span className="ml-2 text-xs text-warning">programado</span>}
                    </td>
                    <td className="px-4 py-3">
                      {o.customer_name}
                      <span className="block text-xs text-muted-foreground">{formatPhone(o.customer_phone)}</span>
                    </td>
                    <td className="px-4 py-3">{deliveryStatus(o)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDateTime(o.created_at)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{money(o.total)}</td>
                    <td className="px-4 py-3">
                      <PaymentState state={o.paymentState} />
                    </td>
                    <td className="px-4 py-3">
                      <OrderStatusBadge status={o.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-center gap-2">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="min-h-11">
                Anterior
              </Button>
              <span className="text-sm text-muted-foreground">
                {page} / {pages}
              </span>
              <Button
                variant="outline"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
                className="min-h-11"
              >
                Siguiente
              </Button>
            </div>
          )}
        </>
      )}

      <OrderDetailSheet order={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

function OrderDetailSheet({ order, onClose }: { order: OrderRow | null; onClose: () => void }) {
  const { currencySymbol, access } = usePanel();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["order-detail", order?.id],
    queryFn: () => fetchOrderDetail(order!.id),
    enabled: Boolean(order),
  });
  const mutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrderStatus }) => updateOrderStatus(id, status),
    onSuccess: (_d, v) => {
      toast.success(`Pedido marcado como ${ORDER_STATUS_LABELS[v.status].toLowerCase()}`);
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-detail", v.id] });
      onClose();
    },
    onError: (e) => toast.error(`No se pudo actualizar: ${(e as Error).message}`),
  });
  const money = (v: number) => formatMoney(v, currencySymbol);
  const status = order && isOrderStatus(order.status) ? order.status : null;
  const next = status ? NEXT_STATUS[status] : undefined;

  return (
    <Sheet open={Boolean(order)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="flex flex-col gap-0 overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
      >
        {order && (
          <>
            <SheetHeader className="border-b p-4">
              <SheetTitle className="flex items-center gap-3">
                {order.number} <OrderStatusBadge status={order.status} />
              </SheetTitle>
              <SheetDescription>{formatDateTime(order.created_at)}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-5 p-4">
              <OrderPayments key={order.id} orderId={order.id} delivery={deliveryStatus(order)} allowConfirm />
              <section className="grid gap-1 text-sm">
                <p className="text-base font-medium">{order.customer_name}</p>
                <p>{formatPhone(order.customer_phone)}</p>
                <p className="text-muted-foreground">
                  {order.delivery_method === "delivery"
                    ? `Envío${order.delivery_zone ? ` · ${order.delivery_zone}` : ""}: ${order.delivery_address ?? ""}`
                    : "Retiro en tienda"}
                </p>
                {order.notes && <p className="rounded-md bg-muted p-2">Nota: {order.notes}</p>}
                <Button asChild variant="outline" className="mt-2 min-h-11 gap-2">
                  <a
                    href={`https://wa.me/${toWhatsAppNumber(order.customer_phone)}?text=${encodeURIComponent(`Hola ${order.customer_name}, te escribimos por tu pedido ${order.number}.`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <WhatsAppIcon className="size-4" /> Escribir al cliente
                  </a>
                </Button>
              </section>

              <section>
                <h3 className="mb-2 text-sm font-medium">Productos</h3>
                {isLoading ? (
                  <Skeleton className="h-24" />
                ) : (
                  <ul className="divide-y rounded-lg border text-sm">
                    {data?.items.map((i) => (
                      <li key={i.id} className="flex justify-between gap-3 p-3">
                        <span>
                          {i.quantity} × {i.product_name}{" "}
                          <span className="text-muted-foreground">{i.variant_label}</span>
                        </span>
                        <span className="shrink-0 tabular-nums">{money(i.line_total)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <dl className="mt-3 grid gap-1 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Subtotal</dt>
                    <dd className="tabular-nums">{money(order.subtotal)}</dd>
                  </div>
                  {Number(order.shipping_cost) > 0 && (
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Envío</dt>
                      <dd className="tabular-nums">{money(order.shipping_cost)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-semibold">
                    <dt>Total</dt>
                    <dd className="tabular-nums">{money(order.total)}</dd>
                  </div>
                </dl>
              </section>

              {data?.events && data.events.length > 0 && (
                <section>
                  <h3 className="mb-2 text-sm font-medium">Historial</h3>
                  <ol className="grid gap-1 text-xs text-muted-foreground">
                    {data.events.map((e) => (
                      <li key={e.id}>
                        {formatDateTime(e.created_at)} ·{" "}
                        {isOrderStatus(e.status) ? ORDER_STATUS_LABELS[e.status] : e.status}
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              <section className="flex flex-col gap-2">
                {next && (
                  <Button
                    size="lg"
                    className="min-h-12"
                    disabled={mutation.isPending}
                    onClick={() => mutation.mutate({ id: order.id, status: next })}
                  >
                    {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
                    Marcar como {ORDER_STATUS_LABELS[next].toLowerCase()}
                  </Button>
                )}
                <Select
                  value={order.status}
                  onValueChange={(v) => mutation.mutate({ id: order.id, status: v as OrderStatus })}
                  disabled={mutation.isPending}
                >
                  <SelectTrigger className="h-11 w-full" aria-label="Cambiar estado">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ORDER_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {ORDER_STATUS_LABELS[s]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!order.invoice_id && order.status !== "cancelled" && can(access, "usar_pos") && (
                  <Button asChild variant="secondary" className="min-h-11 gap-2">
                    <Link href={`/pos?pedido=${order.id}`}>
                      <ReceiptText className="size-4" /> Facturar en el punto de venta
                    </Link>
                  </Button>
                )}
              </section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
