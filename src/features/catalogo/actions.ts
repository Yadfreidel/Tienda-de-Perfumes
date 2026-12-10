"use server";

/**
 * Acciones del panel sobre el catálogo. Escriben con la sesión del usuario:
 * la base (RLS + triggers) decide si tiene permiso. Al terminar invalidan la
 * caché pública del catálogo.
 */
import { revalidatePath, updateTag } from "next/cache";
import type { PostgrestError } from "@supabase/supabase-js";
import { z } from "zod";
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

export async function saveProduct(
  input: ProductInput,
  requestId: string,
  announcementSku?: string,
): Promise<SaveProductResult> {
  if (!z.uuid().safeParse(requestId).success) return { ok: false, error: "Identificador de guardado inválido." };
  const parsed = productInputSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: issue.message,
      path: issue.path.map((part) => (typeof part === "number" ? part : String(part))),
    };
  }
  if (announcementSku !== undefined && !parsed.data.image_url) {
    return { ok: false, error: "Sube una foto principal para publicar el anuncio.", path: ["image_url"] };
  }
  const supabase = await getServerSupabase();
  const args = { p_product: parsed.data, p_request: requestId };
  const { data, error } =
    announcementSku === undefined
      ? await supabase.rpc("save_product_with_inventory", args)
      : await supabase.rpc("save_product_with_announcement", { ...args, p_sku: announcementSku });
  if (error || !data) {
    if (error?.message === "invalid_announcement_offer") {
      return { ok: false, error: "Selecciona una presentación visible con precio de oferta.", path: ["announcement"] };
    }
    let path: (string | number)[] | undefined;
    if (error?.message === "product_request_changed") {
      return {
        ok: false,
        error: "Este intento ya se guardó con otros datos. Abre el producto desde el listado para editarlo.",
      };
    }
    if (error?.message === "initial_stock_permission") {
      return { ok: false, error: "Necesitas permiso de inventario para registrar existencias iniciales." };
    }
    if (error && ["invalid_initial_units", "invalid_initial_cost", "invalid_initial_variant"].includes(error.message)) {
      const index = Number(error.details);
      const cost = error.message === "invalid_initial_cost";
      const path =
        Number.isInteger(index) && index >= 0 && index < parsed.data.variants.length
          ? ["variants", index, cost ? "initial_unit_cost" : "initial_units"]
          : ["variants"];
      return {
        ok: false,
        path,
        error: cost
          ? "Revisa el costo por frasco."
          : "Revisa la cantidad inicial. Solo los frascos nuevos admiten esta entrada.",
      };
    }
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
  if (announcementSku !== undefined) revalidatePath("/anuncios");
  return { ok: true, data: { id: data } };
}

export async function setProductActive(id: string, active: boolean): Promise<ActionResult> {
  const supabase = await getServerSupabase();
  const { error, count } = await supabase.from("products").update({ active }, { count: "exact" }).eq("id", id);
  if (error || count === 0) return { ok: false, error: dbError(error, "No se pudo cambiar el estado") };
  updateTag(TAGS.catalog);
  return { ok: true };
}

export type NamedRow = { id: string; name: string; active: boolean; sort_order?: number };
type NamedResult = { ok: true; data: NamedRow; cacheWarning?: true } | { ok: false; error: string };

async function saveNamed(kind: "brands" | "categories", input: unknown): Promise<NamedResult> {
  const parsed = namedSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { id, name, active, sort_order } = parsed.data;
  const noun = kind === "brands" ? "marca" : "categoría";
  const supabase = await getServerSupabase();
  const slug = slugify(name) || (kind === "brands" ? "marca" : "categoria");
  function write(candidate: string) {
    if (kind === "brands") {
      const table = supabase.from("brands");
      const query = id ? table.update({ name, active }).eq("id", id) : table.insert({ name, active, slug: candidate });
      return query.select("id, name, active").maybeSingle();
    }
    const table = supabase.from("categories");
    const values = { name, active, sort_order };
    const query = id ? table.update(values).eq("id", id) : table.insert({ ...values, slug: candidate });
    return query.select("id, name, active, sort_order").maybeSingle();
  }
  let result = await write(slug);
  if (!id && result.error?.code === "23505" && result.error.message.includes(kind + "_slug_key")) {
    result = await write(slug.slice(0, 43) + "-" + crypto.randomUUID());
  }
  if (result.error?.code === "23505" && result.error.message.includes(kind + "_name_key")) {
    return { ok: false, error: `Ya existe una ${noun} con ese nombre.` };
  }
  if (result.error) {
    if (result.status === 0 || result.status >= 500) {
      return { ok: false, error: "No se pudo confirmar el guardado. Revisa la lista antes de reintentar." };
    }
    if (result.error.code === "42501") return { ok: false, error: `No tienes permiso para guardar esta ${noun}.` };
    return { ok: false, error: `No se pudo guardar la ${noun}. Revisa los datos e inténtalo de nuevo.` };
  }
  if (!result.data) return { ok: false, error: `No se encontró la ${noun} o no tienes permiso para editarla.` };
  try {
    updateTag(TAGS.catalog);
  } catch (error) {
    console.error("El catálogo se guardó, pero falló la invalidación de su caché", error);
    return { ok: true, data: result.data, cacheWarning: true };
  }
  return { ok: true, data: result.data };
}

export async function saveBrand(input: unknown): Promise<NamedResult> {
  return saveNamed("brands", input);
}

export async function saveCategory(input: unknown): Promise<NamedResult> {
  return saveNamed("categories", input);
}
