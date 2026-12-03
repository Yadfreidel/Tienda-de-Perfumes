import { z } from "zod";

export const BUSINESS_TYPES = {
  tienda: "Tienda física",
  revendedor: "Revendedor(a)",
  online: "Venta en línea",
  salon: "Salón o spa",
  otro: "Otro",
} as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .optional()
    .transform((v) => v || undefined);

export const applicationSchema = z.object({
  business_name: z.string().trim().min(2, "Escribe el nombre del negocio").max(120),
  contact_name: z.string().trim().min(2, "Escribe tu nombre").max(120),
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().min(10, "Teléfono de 10 dígitos").max(15, "Teléfono inválido")),
  rnc: optionalText(20),
  city: optionalText(80),
  business_type: z.enum(Object.keys(BUSINESS_TYPES) as [keyof typeof BUSINESS_TYPES]),
  monthly_volume: optionalText(80),
  message: optionalText(600),
  /** Trampa para bots: debe llegar vacío. */
  website: z.string().max(0).optional(),
});

export type ApplicationInput = z.input<typeof applicationSchema>;

export const reviewSchema = z.object({
  id: z.uuid(),
  approve: z.boolean(),
  note: optionalText(300),
  credit_limit: z.number().min(0).max(100_000_000).nullable().optional(),
  credit_days: z.number().int().min(0).max(365).optional(),
});

export const customerPaymentSchema = z.object({
  customer_id: z.uuid(),
  method: z.enum(["cash", "transfer", "card"]),
  amount: z.number().positive("Monto mayor que cero").max(100_000_000),
  reference: optionalText(80),
});

export const customerTermsSchema = z.object({
  id: z.uuid(),
  full_name: z.string().trim().min(2, "Escribe el nombre").max(120),
  business_name: optionalText(120),
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().max(15))
    .optional(),
  email: z.union([z.email("Correo inválido"), z.literal("")]).optional(),
  rnc: optionalText(20),
  address: optionalText(200),
  notes: optionalText(600),
  credit_limit: z.number().min(0).max(100_000_000).nullable(),
  credit_days: z.number().int().min(0).max(365),
});
