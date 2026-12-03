import { z } from "zod";

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable();

const url = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z.url("Enlace inválido (debe empezar con https://)").startsWith("https://", "Use un enlace https://").nullable(),
  )
  .nullable();

export const storeSettingsSchema = z.object({
  business_name: z.string().trim().min(2, "Nombre requerido").max(80),
  slogan: text(120),
  description: text(500),
  rnc: text(20),
  phone: text(30),
  email: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.email("Correo inválido").nullable())
    .nullable(),
  whatsapp_number: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().regex(/^[0-9]{8,15}$/, "WhatsApp: escribe el número con código de país (ej. 18095550000)")),
  address: text(300),
  directions: text(500),
  map_url: url,
  store_photos: z.array(z.url()).max(8),
  social_links: z.object({
    instagram: url.optional(),
    facebook: url.optional(),
    tiktok: url.optional(),
    youtube: url.optional(),
    x: url.optional(),
    whatsapp: url.optional(),
    website: url.optional(),
  }),
  currency_symbol: z.string().trim().min(1).max(5),
  pickup_enabled: z.boolean(),
  delivery_enabled: z.boolean(),
  shipping_zones: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Nombre de zona requerido").max(80),
        cost: z.coerce.number().min(0).max(100000),
      }),
    )
    .max(30),
  free_shipping_over: z.coerce.number().min(0).nullable(),
  payment_methods: z.array(z.string().trim().min(1).max(40)).max(10),
  bank_accounts: z
    .array(
      z.object({
        bank: z.string().trim().min(1).max(60),
        holder: z.string().trim().max(80),
        number: z.string().trim().min(1).max(40),
        type: z.string().trim().max(30),
      }),
    )
    .max(6),
  announcement: text(160),
  hero_title: text(120),
  hero_subtitle: text(200),
  policy_returns: text(4000),
  policy_warranty: text(4000),
  policy_privacy: text(4000),
  policy_terms: text(4000),
  wholesale_min_qty: z.coerce.number().int().min(1).max(1000),
  wholesale_public: z.boolean(),
  tax_rate: z.coerce.number().min(0, "ITBIS inválido").max(100, "ITBIS inválido"),
  prices_include_tax: z.boolean(),
  ticket_width: z.union([z.literal(58), z.literal(80)]),
  ticket_footer: text(200),
});

export type StoreSettingsInput = z.input<typeof storeSettingsSchema>;

const clock = z.string().regex(/^([01]\d|2[0-4]):[0-5]\d(:00)?$/, "Hora inválida");

export const shiftSchema = z
  .object({ opens: clock, closes: clock })
  .refine((s) => s.closes.slice(0, 5) > s.opens.slice(0, 5), { message: "El cierre debe ser después de la apertura" });

export const hoursSchema = z.object({
  weekly: z
    .array(z.object({ weekday: z.number().int().min(0).max(6), opens_at: clock, closes_at: clock }))
    .max(42)
    .superRefine((list, ctx) => {
      list.forEach((s, i) => {
        if (s.closes_at.slice(0, 5) <= s.opens_at.slice(0, 5)) {
          ctx.addIssue({ code: "custom", path: [i], message: "Un turno cierra antes de abrir" });
        }
      });
      for (let d = 0; d < 7; d++) {
        const day = list.filter((s) => s.weekday === d).sort((a, b) => a.opens_at.localeCompare(b.opens_at));
        for (let i = 1; i < day.length; i++) {
          if (day[i].opens_at < day[i - 1].closes_at) {
            ctx.addIssue({ code: "custom", message: "Hay turnos que se solapan el mismo día" });
          }
        }
      }
    }),
  special: z
    .array(
      z.object({
        date: z.iso.date("Fecha inválida"),
        label: z.string().trim().min(1, "Escribe el motivo").max(80),
        closed: z.boolean(),
        shifts: z.array(shiftSchema).max(4),
      }),
    )
    .max(100)
    .refine((list) => new Set(list.map((s) => s.date)).size === list.length, "Hay fechas repetidas"),
  manual_override: z.enum(["auto", "open", "closed"]),
  allow_scheduled_orders: z.boolean(),
});

export type HoursInput = z.input<typeof hoursSchema>;
