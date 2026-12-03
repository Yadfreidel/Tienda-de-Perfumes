import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .optional()
    .transform((v) => (v ? v : null));

export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Moneda de 3 letras (USD, EUR, DOP)");

export const supplierSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Escribe el nombre").max(120),
  contact_name: optionalText(120),
  phone: optionalText(40),
  email: z
    .email("Correo inválido")
    .optional()
    .or(z.literal("").transform(() => undefined))
    .transform((v) => v ?? null),
  country: optionalText(80),
  currency_code: currencySchema,
  payment_terms: optionalText(200),
  notes: optionalText(1000),
  active: z.boolean().default(true),
});
export type SupplierInput = z.input<typeof supplierSchema>;

export const purchaseHeaderSchema = z.object({
  supplier_id: z.uuid("Elige el suplidor"),
  container_number: optionalText(60),
  order_date: z.iso.date("Fecha inválida"),
  currency_code: currencySchema,
  exchange_rate: z.coerce.number().positive("La tasa debe ser mayor que cero").max(100000),
  notes: optionalText(1000),
});
export type PurchaseHeaderInput = z.input<typeof purchaseHeaderSchema>;

export const purchaseItemSchema = z.object({
  id: z.uuid().optional(),
  purchase_order_id: z.uuid(),
  variant_id: z.uuid("Elige el producto"),
  quantity: z.coerce.number().int("Cantidad entera").positive("Cantidad mayor que cero").max(100000),
  supplier_unit_cost: z.coerce.number().min(0, "Costo inválido").max(10_000_000),
  location: optionalText(60),
});
export type PurchaseItemInput = z.input<typeof purchaseItemSchema>;

export const COST_KINDS = {
  flete: "Flete",
  aduana: "Aduana",
  transporte: "Transporte local",
  impuestos: "Impuestos",
  otro: "Otro",
} as const;

export const purchaseCostSchema = z.object({
  purchase_order_id: z.uuid(),
  kind: z.enum(Object.keys(COST_KINDS) as [keyof typeof COST_KINDS, ...(keyof typeof COST_KINDS)[]]),
  description: optionalText(200),
  amount: z.coerce.number().positive("Monto mayor que cero").max(1_000_000_000),
  currency_code: currencySchema,
});
export type PurchaseCostInput = z.input<typeof purchaseCostSchema>;

export const ADJUST_REASONS = {
  merma: "Merma (evaporación, derrame)",
  rotura: "Rotura",
  regalo: "Regalo",
  muestra: "Muestra / probador",
  hallazgo: "Encontrado (entrada)",
  conteo: "Conteo físico",
  otro: "Otro (explique)",
} as const;
export type AdjustReason = keyof typeof ADJUST_REASONS;

export const adjustSchema = z
  .object({
    variant_id: z.uuid(),
    units: z.coerce
      .number()
      .refine((n) => n !== 0, "La cantidad no puede ser cero")
      .refine((n) => Math.abs(n) <= 100000, "Cantidad demasiado grande"),
    reason: z.enum(Object.keys(ADJUST_REASONS) as [AdjustReason, ...AdjustReason[]], { error: "Elige el motivo" }),
    note: optionalText(300),
  })
  .superRefine((v, ctx) => {
    if (v.reason === "otro" && !v.note) ctx.addIssue({ code: "custom", path: ["note"], message: "Explique el motivo" });
  });
export type AdjustInput = z.input<typeof adjustSchema>;

export const countSchema = z.object({
  variant_id: z.uuid(),
  full_units: z.coerce.number().int("Frascos enteros").min(0),
  open_ml: z.coerce.number().min(0),
  note: optionalText(300),
});
export type CountInput = z.input<typeof countSchema>;

export const waitlistRequestSchema = z.object({
  variant_id: z.uuid(),
  name: z.string().trim().min(2, "Escribe tu nombre").max(120),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().min(7, "Teléfono inválido").max(15, "Teléfono inválido")),
  website: z.string().max(0).optional(),
});
export type WaitlistRequest = z.input<typeof waitlistRequestSchema>;
