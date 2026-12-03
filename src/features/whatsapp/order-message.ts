/**
 * Mensaje de pedido para WhatsApp y enlace wa.me.
 * Se arma con los datos que DEVUELVE la base (create_order), no con los del
 * carrito, para que precios y totales sean los oficiales.
 */
import { formatMoney } from "@/lib/format/money";
import { formatPhone, phoneDigits } from "@/lib/format/phone";

export type OrderMessageItem = {
  product_name: string;
  variant_label: string;
  quantity: number;
  unit_price: number | string;
  line_total: number | string;
};

export type OrderMessageInput = {
  number: string;
  kind?: "retail" | "wholesale";
  customer_name: string;
  customer_phone: string;
  delivery_method: "pickup" | "delivery";
  delivery_zone?: string | null;
  delivery_address?: string | null;
  notes?: string | null;
  subtotal: number | string;
  shipping_cost: number | string;
  total: number | string;
  currency_symbol?: string;
  items: OrderMessageItem[];
};

export function buildOrderMessage(order: OrderMessageInput): string {
  const money = (v: number | string) => formatMoney(v, order.currency_symbol);
  const lines: string[] = [
    `Nuevo pedido ${order.kind === "wholesale" ? "mayorista " : ""}${order.number}`,
    `Cliente: ${order.customer_name}`,
    `Teléfono: ${formatPhone(order.customer_phone)}`,
    `Entrega: ${order.delivery_method === "delivery" ? "Envío a domicilio" : "Retiro en tienda"}`,
  ];
  if (order.delivery_method === "delivery") {
    if (order.delivery_zone) lines.push(`Zona: ${order.delivery_zone}`);
    if (order.delivery_address) lines.push(`Dirección: ${order.delivery_address}`);
  }
  if (order.notes) lines.push(`Notas: ${order.notes}`);

  lines.push("");
  for (const item of order.items) {
    const label = item.variant_label.replace(/ ml$/, "ml");
    lines.push(
      `${item.quantity} x ${item.product_name} ${label} - ${money(item.unit_price)} = ${money(item.line_total)}`,
    );
  }
  lines.push("");

  if (Number(order.shipping_cost) > 0) {
    lines.push(`Subtotal: ${money(order.subtotal)}`);
    lines.push(`Envío: ${money(order.shipping_cost)}`);
  }
  lines.push(`Total: ${money(order.total)}`);
  return lines.join("\n");
}

export function buildWhatsAppUrl(number: string, text: string): string {
  return `https://wa.me/${phoneDigits(number)}?text=${encodeURIComponent(text)}`;
}
