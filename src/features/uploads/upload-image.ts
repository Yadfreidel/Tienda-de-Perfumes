"use client";

/**
 * Sube una imagen al bucket público. Antes la reduce (máx. 1600 px) y la
 * convierte a WebP para que cargue rápido con datos móviles.
 * SVG e ICO se suben tal cual. La autorización la decide la política de Storage.
 */
import { getBrowserSupabase } from "@/lib/supabase/client";

const BUCKET = "public-assets";
const MAX_SIDE = 1600;
const MAX_BYTES = 5 * 1024 * 1024;

async function toWebp(file: File, maxSide: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo procesar la imagen");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo convertir a WebP"))), "image/webp", 0.85),
  );
}

export async function uploadPublicImage(
  file: File,
  folder: string,
  options: { maxSide?: number } = {},
): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("El archivo debe ser una imagen");
  const keepAsIs = file.type === "image/svg+xml" || file.type.includes("icon");
  const body = keepAsIs ? file : await toWebp(file, options.maxSide ?? MAX_SIDE);
  if (body.size > MAX_BYTES) throw new Error("La imagen pesa más de 5 MB");

  const ext = keepAsIs ? (file.name.split(".").pop() ?? "img").toLowerCase() : "webp";
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const supabase = getBrowserSupabase();
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, {
    contentType: keepAsIs ? file.type : "image/webp",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error)
    throw new Error(error.message.includes("row-level") ? "No tienes permiso para subir imágenes" : error.message);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
