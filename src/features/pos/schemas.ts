import { z } from "zod";

const money = z.coerce.number().min(0, "Monto inválido").max(10_000_000, "Monto demasiado alto");

export const paymentSchema = z.object({
  method: z.enum(["cash", "transfer", "card"]),
  amount: z.coerce.number().positive("El pago debe ser mayor que cero").max(10_000_000),
  reference: z.string().trim().max(80).optional(),
});

export const invoiceSchema = z.object({
  price_list: z.enum(["retail", "wholesale"]),
  customer_id: z.uuid().nullable(),
  customer: z
    .object({
      name: z.string().trim().max(120),
      phone: z.string().trim().max(30),
      rnc: z.string().trim().max(20),
    })
    .nullable(),
  order_id: z.uuid().nullable(),
  items: z
    .array(
      z.object({
        variant_id: z.uuid(),
        sale_unit: z.enum(["unit", "ml"]),
        quantity: z.coerce.number().positive("Cantidad inválida").max(10_000),
        discount: money,
      }),
    )
    .min(1, "El ticket está vacío")
    .max(100, "Máximo 100 líneas por factura"),
  invoice_discount: money,
  discount_reason: z.string().trim().max(200),
  shipping_cost: money,
  payments: z.array(paymentSchema).max(10),
  notes: z.string().trim().max(500),
});

export type InvoiceInput = z.input<typeof invoiceSchema>;

export const openSessionSchema = z.object({
  opening_amount: money,
  notes: z.string().trim().max(300).optional(),
});

export const closeSessionSchema = z.object({
  counted_cash: money,
  notes: z.string().trim().max(300).optional(),
});

export const abonoSchema = z.object({
  invoice_id: z.uuid(),
  method: z.enum(["cash", "transfer", "card"]),
  amount: z.coerce.number().positive("El abono debe ser mayor que cero").max(10_000_000),
  reference: z.string().trim().max(80).optional(),
});

export const voidSchema = z.object({
  invoice_id: z.uuid(),
  reason: z.string().trim().min(3, "Escribe el motivo").max(300),
});

export const returnSchema = z.object({
  invoice_id: z.uuid(),
  reason: z.string().trim().min(3, "Escribe el motivo").max(300),
  refund_method: z.enum(["cash", "transfer", "card"]),
  items: z
    .array(z.object({ invoice_item_id: z.uuid(), quantity: z.coerce.number().min(0).max(10_000) }))
    .refine((list) => list.some((i) => i.quantity > 0), "Elige al menos un producto para devolver"),
});
