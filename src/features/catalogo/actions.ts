"use server";

/**
 * Acciones del panel sobre el catálogo. Escriben con la sesión del usuario:
 * la base (RLS + triggers) decide si tiene permiso. Al terminar invalidan la
 * caché pública del catálogo.
 */
import { updateTag } from "next/cache";
import type { PostgrestError } from "@supabase/supabase-js";
import { TAGS } from "@/features/tienda/cache-tags";
import { getServerSupabase } from "@/lib/supabase/server";
import { namedSchema, productInputSchema, type ProductInput } from "./schemas";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

function dbError(error: PostgrestError | null, fallback = "No se pudo guardar"): string {
  if (!error) return fallback;
  if (error.code === "23505") {
    if (/sku/.test(error.message)) return "Ese SKU ya existe en otro producto";
    if (/barcode/.test(error.message)) return "Ese código de barras ya existe";
    if (/slug/.test(error.message)) return "Ya existe un producto con ese nombre";
    return "Ya existe un registro con esos datos";
  }
  if (error.code === "42501" || /row-level security|permission/i.test(error.message)) {
    return /editar_precios/.test(error.message)
      ? "No tienes permiso para cambiar precios"
      : "No tienes permiso para esta acción";
  }
  return `${fallback}: ${error.message}`;
}

function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

type SaveProductResult = { ok: true; data: { id: string } } | { ok: false; error: string; path?: (string | number)[] };

export async function saveProduct(input: ProductInput): Promise<SaveProductResult> {
  const parsed = productInputSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: issue.message,
      path: issue.path.map((part) => (typeof part === "number" ? part : String(part))),
    };
  }
  const supabase = await getServerSupabase();
  // Una sola transacción en la base (save_product); RLS aplica al usuario.
  const { data, error } = await supabase.rpc("save_product", { p_product: parsed.data });
  if (error || !data) {
    let path: (string | number)[] | undefined;
    if (error?.code === "23505") {
      const field = /sku/.test(error.message) ? "sku" : /barcode/.test(error.message) ? "barcode" : null;
      if (field) {
        let index = parsed.data.variants.findIndex(
          (variant) => variant[field] && error.details?.includes(`(${variant[field]})`),
        );
        const submitted = parsed.data.variants.map((variant) => variant[field]);
        if (index < 0) index = submitted.findIndex((value, i) => value !== null && submitted.indexOf(value) < i);
        // PostgreSQL puede omitir el valor duplicado cuando aplica RLS.
        if (index < 0) {
          const values = submitted.filter((value) => value !== null && value !== "");
          if (values.length) {
            const { data: matches } = await supabase
              .from("product_variants")
              .select("id, sku, barcode")
              .in(field, values);
            index = parsed.data.variants.findIndex((variant) =>
              matches?.some((match) => match.id !== variant.id && match[field] === variant[field]),
            );
          }
        }
        path = index < 0 ? ["variants"] : ["variants", index, field];
      } else if (/slug/.test(error.message)) path = ["name"];
    } else if (error?.code === "22023" && error.message === "Los decants necesitan un frasco activo") {
      path = ["variants"];
    }
    return { ok: false, error: dbError(error), path };
  }
  updateTag(TAGS.catalog);
  return { ok: true, data: { id: data } };
}

export async function setProductActive(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await getServerSupabase();
  const { error, count } = await supabase.from("products").update({ active }, { count: "exact" }).eq("id", id);
  if (error || count === 0) return { ok: false, error: dbError(error, "No se pudo cambiar el estado") };
  updateTag(TAGS.catalog);
  return { ok: true };
}

export async function saveBrand(input: unknown): Promise<ActionResult> {
  const parsed = namedSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { id, name, active } = parsed.data;
  const supabase = await getServerSupabase();
  const { error } = id
    ? await supabase.from("brands").update({ name, active }).eq("id", id)
    : await supabase.from("brands").insert({ name, active, slug: slugify(name) });
  if (error) return { ok: false, error: dbError(error) };
  updateTag(TAGS.catalog);
  return { ok: true };
}

export async function saveCategory(input: unknown): Promise<ActionResult> {
  const parsed = namedSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { id, name, active, sort_order } = parsed.data;
  const supabase = await getServerSupabase();
  const { error } = id
    ? await supabase.from("categories").update({ name, active, sort_order }).eq("id", id)
    : await supabase.from("categories").insert({ name, active, sort_order, slug: slugify(name) });
  if (error) return { ok: false, error: dbError(error) };
  updateTag(TAGS.catalog);
  return { ok: true };
}
