"use client";

import { useState } from "react";
import { CheckCircle2, ImageUp, Loader2, XCircle } from "lucide-react";
import { uploadPublicImage } from "@/features/uploads/upload-image";
import { setProductImageBySku } from "./actions";

type Item = { name: string; sku: string; status: "pending" | "ok" | "error"; message?: string };

/** Fotos en bloque: el nombre del archivo es el código (L7-OI-100.jpg). */
export function BulkPhotos() {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);

  async function run(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files].slice(0, 200);
    const initial: Item[] = list.map((f) => ({
      name: f.name,
      sku: f.name.replace(/\.[^.]+$/, "").trim(),
      status: "pending",
    }));
    setItems(initial);
    setBusy(true);
    const update = (i: number, patch: Partial<Item>) =>
      setItems((xs) => xs.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
    // De 3 en 3 para no saturar la conexión móvil.
    for (let i = 0; i < list.length; i += 3) {
      await Promise.all(
        list.slice(i, i + 3).map(async (file, k) => {
          const idx = i + k;
          try {
            const url = await uploadPublicImage(file, "productos");
            const r = await setProductImageBySku(initial[idx].sku, url);
            update(idx, r.ok ? { status: "ok", message: r.data?.product } : { status: "error", message: r.error });
          } catch (e) {
            update(idx, { status: "error", message: (e as Error).message });
          }
        }),
      );
    }
    setBusy(false);
  }

  const ok = items.filter((i) => i.status === "ok").length;
  return (
    <section className="rounded-xl border bg-card p-4">
      <h2 className="font-heading text-lg">Fotos en bloque</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Nombre cada foto con el código del frasco (por ejemplo <code>L7-OI-100.jpg</code>). Se convierten a WebP y se
        asignan al producto.
      </p>
      <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm focus-within:ring-2 focus-within:ring-ring hover:bg-accent">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ImageUp className="size-4" />} Elegir fotos
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={busy}
          className="sr-only"
          onChange={(e) => {
            run(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {items.length > 0 && (
        <>
          <p className="mt-3 text-sm" aria-live="polite">
            {ok} de {items.length} asignadas
          </p>
          <ul className="mt-2 max-h-72 divide-y overflow-y-auto rounded-lg border text-sm">
            {items.map((it) => (
              <li key={it.name} className="flex items-center gap-2 p-2">
                {it.status === "pending" && <Loader2 className="size-4 shrink-0 animate-spin" />}
                {it.status === "ok" && <CheckCircle2 className="size-4 shrink-0 text-success" />}
                {it.status === "error" && <XCircle className="size-4 shrink-0 text-destructive" />}
                <span className="font-mono text-xs">{it.name}</span>
                {it.message && <span className="ml-auto truncate text-xs text-muted-foreground">{it.message}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
