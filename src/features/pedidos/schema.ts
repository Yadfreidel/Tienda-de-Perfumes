/** Validación del pedido web (la usan el formulario y el servidor). */
import { z } from "zod";

export const orderRequestSchema = z
  .object({
    customer: z.object({
      name: z.string().trim().min(2, "Escribe tu nombre").max(120, "Nombre demasiado largo"),
      phone: z
        .string()
        .trim()
        .transform((v) => v.replace(/\D/g, ""))
        .pipe(z.string().min(7, "Teléfono inválido").max(15, "Teléfono inválido")),
      email: z
        .email("Correo inválido")
        .optional()
        .or(z.literal("").transform(() => undefined)),
    }),
    delivery: z.object({
      method: z.enum(["pickup", "delivery"], { error: "Elige cómo recibir tu pedido" }),
      zone: z.string().trim().max(120).optional(),
      address: z.string().trim().max(300, "Dirección demasiado larga").optional(),
    }),
    notes: z.string().trim().max(500, "Máximo 500 caracteres").optional(),
    items: z
      .array(
        z.object({
          variant_id: z.uuid(),
          quantity: z.number().int().min(1).max(999),
        }),
      )
      .min(1, "Tu carrito está vacío")
      .max(50, "Demasiados productos en un pedido"),
    scheduled: z.boolean().optional(),
    whatsapp_opt_in: z.boolean().optional(),
    kind: z.enum(["retail", "wholesale"]).optional(),
    // Trampa para bots: debe llegar vacío.
    website: z.string().max(0).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.delivery.method === "delivery" && !v.delivery.address) {
      ctx.addIssue({ code: "custom", path: ["delivery", "address"], message: "Escribe la dirección de entrega" });
    }
  });

export type OrderRequest = z.infer<typeof orderRequestSchema>;

/** Respuesta de create_order. */
export type CreatedOrder = {
  id: string;
  number: string;
  kind?: "retail" | "wholesale";
  customer_name: string;
  customer_phone: string;
  delivery_method: "pickup" | "delivery";
  delivery_zone: string | null;
  delivery_address: string | null;
  notes: string | null;
  subtotal: number;
  shipping_cost: number;
  total: number;
  currency_symbol: string;
  whatsapp_number: string;
  items: {
    product_name: string;
    variant_label: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }[];
};

/** Mensajes para los códigos de error de create_order. */
export const ORDER_ERRORS: Record<string, string> = {
  invalid_name: "Escribe tu nombre.",
  invalid_phone: "Revisa tu número de teléfono.",
  invalid_notes: "Las notas son demasiado largas.",
  invalid_address: "Escribe la dirección de entrega.",
  invalid_zone: "Elige una zona de envío válida.",
  invalid_delivery_method: "Elige cómo recibir tu pedido.",
  pickup_disabled: "El retiro en tienda no está disponible ahora.",
  delivery_disabled: "Los envíos no están disponibles ahora.",
  invalid_items: "Revisa las cantidades de tu carrito.",
  unavailable_items: "Algún producto de tu carrito ya no está disponible. Actualiza tu carrito.",
  out_of_stock: "No hay suficiente existencia de algún producto. Ajusta la cantidad o quítalo del carrito.",
  scheduled_not_allowed: "No aceptamos pedidos programados en este momento.",
  wholesale_min_qty: "Tu pedido mayorista no llega a la cantidad mínima.",
  wholesale_not_allowed:
    "Los precios mayoristas son para clientes mayoristas aprobados. Inicia sesión o solicita tu cuenta.",
  rate_limited: "Has enviado varios pedidos seguidos. Espera unos minutos e inténtalo de nuevo.",
  closed: "La tienda está cerrada. Podrás enviar tu pedido cuando abramos.",
  invalid_request: "Revisa los datos del pedido.",
  server_error: "No pudimos registrar tu pedido. Inténtalo de nuevo en unos minutos.",
};
