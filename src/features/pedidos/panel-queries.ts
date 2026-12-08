"use client";

/** Consultas del panel de pedidos (navegador + RLS) y suscripción en vivo. */
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getBrowserSupabase } from "@/lib/supabase/client";
import type { Tables } from "@/lib/supabase/database.types";
import type { OrderStatus } from "./status";
import type { OrderPayment } from "./order-payment";

export async function fetchOrderPayment(id: string) {
  const { data, error } = await getBrowserSupabase().rpc("order_payment_info", { p_order: id });
  if (error) throw error;
  return data as unknown as OrderPayment | null;
}

export const ORDERS_PAGE_SIZE = 20;

export type OrderRow = Pick<
  Tables<"orders">,
  | "id"
  | "number"
  | "status"
  | "customer_name"
  | "customer_phone"
  | "delivery_method"
  | "delivery_zone"
  | "delivery_address"
  | "notes"
  | "subtotal"
  | "shipping_cost"
  | "total"
  | "scheduled"
  | "created_at"
  | "invoice_id"
> & { paymentState?: OrderPayment["status"] };

export async function fetchOrders(params: { status: OrderStatus | "all" | "open"; search: string; page: number }) {
  let q = getBrowserSupabase()
    .from("orders")
    .select(
      "id, number, status, customer_name, customer_phone, delivery_method, delivery_zone, delivery_address, notes, subtotal, shipping_cost, total, scheduled, created_at, invoice_id",
      { count: "exact" },
    )
    .order("created_at", { ascending: false });

  if (params.status === "open") q = q.in("status", ["new", "confirmed", "preparing", "ready"]);
  else if (params.status !== "all") q = q.eq("status", params.status);

  const s = params.search.trim();
  if (s) {
    const digits = s.replace(/\D/g, "");
    const safe = s.replace(/[,()%*\\]/g, " ");
    const ors = [`number.ilike.*${safe}*`, `customer_name.ilike.*${safe}*`];
    if (digits.length >= 3) ors.push(`customer_phone.ilike.*${digits}*`);
    q = q.or(ors.join(","));
  }

  const from = (params.page - 1) * ORDERS_PAGE_SIZE;
  const { data, error, count } = await q.range(from, from + ORDERS_PAGE_SIZE - 1);
  if (error) throw error;
  const states = data.length
    ? await getBrowserSupabase().rpc("list_order_payment_states", { p_orders: data.map((row) => row.id) })
    : null;
  if (states?.error) throw states.error;
  const payments = states?.data as Record<string, OrderPayment["status"]> | null;
  const rows: OrderRow[] = data.map((row) => ({ ...row, paymentState: payments?.[row.id] }));
  return { rows, total: count ?? 0 };
}

export async function fetchOrderDetail(id: string) {
  const supabase = getBrowserSupabase();
  const [items, events] = await Promise.all([
    supabase
      .from("order_items")
      .select("id, product_name, variant_label, quantity, unit_price, line_total")
      .eq("order_id", id)
      .order("product_name"),
    supabase.from("order_events").select("id, status, created_at, note").eq("order_id", id).order("created_at"),
  ]);
  if (items.error) throw items.error;
  if (events.error) throw events.error;
  return { items: items.data, events: events.data };
}

export async function updateOrderStatus(id: string, status: OrderStatus) {
  const { error } = await getBrowserSupabase().from("orders").update({ status }).eq("id", id);
  if (error) throw error;
}

/** Escucha pedidos nuevos o cambios (Supabase Realtime) y refresca las listas. */
export function useOrdersRealtime(notify = true) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const supabase = getBrowserSupabase();
    const channel = supabase
      .channel("orders-panel")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
        queryClient.invalidateQueries({ queryKey: ["orders"] });
        queryClient.invalidateQueries({ queryKey: ["dashboard"] });
        if (notify) {
          const row = payload.new as Partial<OrderRow>;
          toast.success(`Nuevo pedido ${row.number ?? ""}`, { description: row.customer_name ?? undefined });
        }
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders" }, () => {
        queryClient.invalidateQueries({ queryKey: ["orders"] });
        queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient, notify]);
}
