import { z } from "zod";

const money = z.coerce.number().min(0, "No puede ser negativo").max(10_000_000).multipleOf(0.01, "Máximo 2 decimales");
const initialUnits = z
  .union([z.number(), z.string().trim().regex(/^\d*$/, "Escribe una cantidad entera no negativa").transform(Number)])
  .pipe(
    z
      .number()
      .int("Escribe una cantidad entera no negativa")
      .min(0, "La cantidad no puede ser negativa")
      .max(100_000_000, "La cantidad máxima es 100 000 000"),
  );
const initialCost = z
  .union([z.number(), z.string().trim().min(1, "Indica el costo por frasco").transform(Number)])
  .pipe(
    z
      .number()
      .min(0, "El costo no puede ser negativo")
      .max(10_000_000, "El costo máximo es RD$ 10 000 000")
      .multipleOf(0.0001, "El costo admite hasta 4 decimales"),
  );
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

export const variantInputSchema = z.object({
  id: z.uuid().optional(),
  sku: z.string().trim().min(1, "SKU requerido").max(60),
  barcode: optionalText(60),
  kind: z.enum(["bottle", "decant"]),
  size_ml: z.coerce.number().positive("Tamaño inválido").max(5000),
  retail_price: money,
  compare_at_price: money
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  active: z.boolean().default(true),
  initial_units: initialUnits.optional(),
  initial_unit_cost: initialCost.optional(),
});

const notes = z.array(z.string().trim().min(1).max(40)).max(15).default([]);

export const productInputSchema = z
  .object({
    id: z.uuid().optional(),
    name: z.string().trim().min(2, "Nombre requerido").max(120),
    brand_id: z.uuid().nullable(),
    category_id: z.uuid().nullable(),
    gender: z.enum(["hombre", "mujer", "unisex"]),
    concentration: optionalText(30),
    description: optionalText(2000),
    notes_top: notes,
    notes_heart: notes,
    notes_base: notes,
    image_url: z.url().nullable(),
    featured: z.boolean(),
    active: z.boolean(),
    variants: z.array(variantInputSchema).min(1, "Agrega al menos una presentación").max(20),
  })
  .superRefine((p, ctx) => {
    const skus = new Set<string>();
    p.variants.forEach((v, i) => {
      const key = v.sku.toLowerCase();
      if (skus.has(key)) ctx.addIssue({ code: "custom", path: ["variants", i, "sku"], message: "SKU repetido" });
      skus.add(key);
      if (v.compare_at_price !== null && v.compare_at_price <= v.retail_price) {
        ctx.addIssue({
          code: "custom",
          path: ["variants", i, "compare_at_price"],
          message: "El precio anterior debe ser mayor al actual",
        });
      }
      if ((v.initial_units ?? 0) > 0) {
        if (v.id || v.kind !== "bottle") {
          ctx.addIssue({
            code: "custom",
            path: ["variants", i, "initial_units"],
            message: "Solo los frascos nuevos admiten inventario inicial",
          });
        }
        if (v.initial_unit_cost === undefined) {
          ctx.addIssue({
            code: "custom",
            path: ["variants", i, "initial_unit_cost"],
            message: "Indica el costo por frasco para registrar el inventario inicial",
          });
        }
      }
    });
    if (p.variants.some((v) => v.kind === "decant") && !p.variants.some((v) => v.kind === "bottle")) {
      ctx.addIssue({ code: "custom", path: ["variants"], message: "Los decants necesitan un frasco del cual salir" });
    }
  });

export type ProductInput = z.input<typeof productInputSchema>;

export const namedSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Nombre requerido").max(80),
  active: z.boolean().default(true),
  sort_order: z.coerce.number().int().min(0).max(999).optional(),
});

/** Convierte "Bergamota, Pimienta rosa" en lista. */
export function parseNotes(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}
