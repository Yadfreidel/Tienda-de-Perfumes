"use server";

/**
 * Acciones de configuración (tienda, horario, tema). Escriben con la sesión
 * del usuario: RLS exige el permiso gestionar_tienda. Al guardar invalidan la
 * caché pública para que el cambio se vea al instante en toda la app.
 */
import { updateTag } from "next/cache";
import { z } from "zod";
import type { PostgrestError } from "@supabase/supabase-js";
import { fixContrast, themeSettingsSchema } from "@/features/tema/theme";
import { TAGS } from "@/features/tienda/cache-tags";
import { getServerSupabase } from "@/lib/supabase/server";
import { hoursSchema, storeSettingsSchema } from "./schemas";

export type ActionResult = { ok: true } | { ok: false; error: string };

function fail(error: PostgrestError | null, count?: number | null): ActionResult | null {
  if (error) {
    return {
      ok: false,
      error: /row-level|permission|42501/i.test(`${error.code} ${error.message}`)
        ? "No tienes permiso para cambiar la configuración"
        : `No se pudo guardar: ${error.message}`,
    };
  }
  if (count === 0) return { ok: false, error: "No tienes permiso para cambiar la configuración" };
  return null;
}

export async function saveStoreSettings(input: unknown): Promise<ActionResult> {
  const parsed = storeSettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const supabase = await getServerSupabase();
  const { error, count } = await supabase.from("store_settings").update(parsed.data, { count: "exact" }).eq("id", 1);
  const f = fail(error, count);
  if (f) return f;
  updateTag(TAGS.settings);
  return { ok: true };
}

export async function saveHours(input: unknown): Promise<ActionResult> {
  const parsed = hoursSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { weekly, special, manual_override, allow_scheduled_orders } = parsed.data;
  const supabase = await getServerSupabase();

  const { error } = await supabase.rpc("save_business_hours", { p_hours: { weekly, special } });
  const f1 = fail(error);
  if (f1) return f1;
  const res = await supabase
    .from("store_settings")
    .update({ manual_override, allow_scheduled_orders }, { count: "exact" })
    .eq("id", 1);
  const f2 = fail(res.error, res.count);
  if (f2) return f2;

  updateTag(TAGS.hours);
  updateTag(TAGS.settings);
  return { ok: true };
}

/** Cambio rápido del interruptor manual (Abierto / Cerrado / Automático). */
export async function setManualOverride(value: "auto" | "open" | "closed"): Promise<ActionResult> {
  if (!["auto", "open", "closed"].includes(value)) return { ok: false, error: "Valor inválido" };
  const supabase = await getServerSupabase();
  const { error, count } = await supabase
    .from("store_settings")
    .update({ manual_override: value }, { count: "exact" })
    .eq("id", 1);
  const f = fail(error, count);
  if (f) return f;
  updateTag(TAGS.settings);
  updateTag(TAGS.hours);
  return { ok: true };
}

export async function saveTheme(input: unknown): Promise<ActionResult> {
  const parsed = themeSettingsSchema
    .extend({
      logo_url: z.url().max(1000).nullable(),
      logo_dark_url: z.url().max(1000).nullable(),
      favicon_url: z.url().max(1000).nullable(),
      hero_image_url: z.url().max(1000).nullable(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  // El texto siempre debe ser legible: se corrige el contraste antes de guardar.
  const data = { ...parsed.data, colors: fixContrast(parsed.data.colors) };
  for (const key of ["logo_url", "logo_dark_url", "favicon_url", "hero_image_url"] as const) {
    const v = data[key];
    if (v !== null && !/^https:\/\//.test(v)) return { ok: false, error: "Las imágenes deben subirse desde el panel" };
  }

  const supabase = await getServerSupabase();
  const { error, count } = await supabase.from("theme_settings").update(data, { count: "exact" }).eq("id", 1);
  const f = fail(error, count);
  if (f) return f;
  updateTag(TAGS.theme);
  return { ok: true };
}
