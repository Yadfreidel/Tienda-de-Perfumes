"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getStoreSettings } from "@/features/tienda/data";
import { requirePermission } from "@/lib/permissions/server";
import { getServerSupabase } from "@/lib/supabase/server";
import { parseWallTime, validDestination, validExternalDestination } from "./model";

const path = "/anuncios";
const inputSchema = z.object({
  id: z.uuid(),
  editing: z.boolean(),
  kind: z.enum(["catalog", "publicity"]),
  hasLink: z.boolean(),
  variantId: z.uuid().nullable(),
  title: z.string().trim().max(120),
  body: z.string().trim().max(400),
  image: z
    .url({ protocol: /^https?$/ })
    .max(2048)
    .nullable(),
  label: z.string().trim().max(40),
  destination: z.string().trim().max(2048),
  start: z.string().max(16),
  end: z.string().max(16),
  publish: z.boolean(),
});

type Result = { ok: true } | { ok: false; error: string };
const failed = (error: string): Result => ({ ok: false, error });

export async function saveAnnouncement(input: unknown): Promise<Result> {
  await requirePermission("gestionar_productos", path);
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return failed("Revisa el título, la imagen y el enlace del anuncio.");
  const ad = parsed.data;
  const [{ timezone }, supabase] = await Promise.all([getStoreSettings(), getServerSupabase()]);
  const enteredStart = ad.start ? parseWallTime(ad.start, timezone) : null;
  const endsAt = ad.end ? parseWallTime(ad.end, timezone) : null;
  if ((ad.start && !enteredStart) || (ad.end && !endsAt)) {
    return failed("Indica fechas válidas. El fin debe ser posterior al inicio.");
  }

  const { data: existing, error: readError } = ad.editing
    ? await supabase.from("announcements").select("*").eq("id", ad.id).single()
    : { data: null, error: null };
  if (readError) return failed("No se pudo cargar el anuncio para guardarlo.");
  const status = ad.publish ? "published" : (existing?.status ?? "draft");
  const { variantId } = ad;
  const linked = ad.kind === "catalog";
  if (existing && linked !== existing.offer_linked) return failed("El tipo de anuncio no se puede cambiar.");
  const sameVariant = linked && existing?.variant_id === variantId;
  let title = ad.title;
  let requiresDiscount = true;
  let destination: string | null = null;
  let image = ad.image;
  let label = ad.label || "Más información";

  if (linked) {
    if (!variantId && (ad.publish || !sameVariant)) return failed("Elige un producto y una presentación.");
    if (sameVariant && existing) {
      ({ title, requires_discount: requiresDiscount, destination, image_url: image, button_label: label } = existing);
    } else if (variantId) {
      const { data: variant, error } = await supabase
        .from("product_variants")
        .select("retail_price, compare_at_price, products!inner(name)")
        .eq("id", variantId)
        .eq("active", true)
        .eq("products.active", true)
        .maybeSingle();
      if (error || !variant?.products) return failed("La presentación seleccionada no está visible en el catálogo.");
      requiresDiscount = (variant.compare_at_price ?? 0) > variant.retail_price;
      title = variant.products.name;
      image = null;
      label = requiresDiscount ? "Ver oferta" : "Ver producto";
    }
  } else {
    if (!title) return failed("Indica el título de la publicidad.");
    if (ad.hasLink) {
      // Los destinos internos previamente guardados se conservan mientras no se cambien.
      const unchanged = ad.destination === existing?.destination && validDestination(ad.destination);
      if (!unchanged && !validExternalDestination(ad.destination))
        return failed("Indica un enlace externo HTTPS válido.");
      destination = ad.destination;
    }
  }
  const startsAt = enteredStart ?? existing?.starts_at ?? (ad.publish ? new Date().toISOString() : null);
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
    return failed("El fin debe ser posterior al inicio.");
  }
  if (ad.publish && endsAt && Date.parse(endsAt) <= Date.now()) {
    return failed("Actualiza la vigencia antes de publicar o reactivar.");
  }
  if (status === "published") {
    if (!startsAt) return failed("Indica la fecha y hora de inicio.");
    if (!linked && !image) return failed("Agrega una imagen para publicar.");
  }

  const values = {
    id: ad.id,
    title,
    body: ad.body,
    image_url: image,
    button_label: label,
    destination,
    variant_id: linked ? variantId : null,
    offer_linked: linked,
    requires_discount: requiresDiscount,
    starts_at: startsAt,
    ends_at: endsAt,
    status,
  };
  const result = await (existing
    ? supabase
        .from("announcements")
        .update(values)
        .eq("id", ad.id)
        .eq("status", existing.status)
        .select("id")
        .maybeSingle()
    : supabase.from("announcements").upsert(values, { onConflict: "id", ignoreDuplicates: true }));
  if (result.error) return failed("No se pudo guardar el anuncio. Revisa los datos e inténtalo de nuevo.");
  if (existing && !result.data) return failed("El estado del anuncio cambió durante el guardado. Vuelve a abrirlo.");
  revalidatePath(path);
  return { ok: true };
}

export async function changeAnnouncementStatus(id: string, operation: "pause" | "resume" | "archive"): Promise<Result> {
  await requirePermission("gestionar_productos", path);
  if (!z.uuid().safeParse(id).success || !["pause", "resume", "archive"].includes(operation)) {
    return failed("Acción inválida.");
  }
  const supabase = await getServerSupabase();
  const status = operation === "pause" ? "paused" : operation === "resume" ? "published" : "archived";
  let query = supabase.from("announcements").update({ status }).eq("id", id);
  if (operation === "pause") query = query.eq("status", "published");
  if (operation === "resume") {
    query = query
      .in("status", ["paused", "archived"])
      .not("starts_at", "is", null)
      .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
      .or("offer_linked.eq.false,variant_id.not.is.null");
  }
  const { data, error } = await query.select("id").maybeSingle();
  if (error || !data) {
    return failed(
      operation === "resume"
        ? "No se pudo reactivar. Abre el anuncio y revisa su vigencia, oferta y contenido."
        : "No se pudo cambiar el estado del anuncio.",
    );
  }
  revalidatePath(path);
  return { ok: true };
}
