"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { Ellipsis, Megaphone, Plus } from "lucide-react";
import { toast } from "sonner";
import { ImageUpload } from "@/components/image-upload";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import type { CatalogProduct } from "@/features/tienda/types";
import { defaultVariant, variantLabel } from "@/features/tienda/variant";
import { AnnouncementCard } from "./announcement-card";
import { changeAnnouncementStatus, saveAnnouncement } from "./actions";
import {
  announcementStatus,
  statusLabels,
  validDestination,
  wallTime,
  type Announcement,
  type DisplayAnnouncement,
} from "./model";
import styles from "./announcement.module.css";

type Product = Pick<CatalogProduct, "id" | "name" | "slug" | "image_url" | "variants">;
type Draft = {
  id: string;
  editing: boolean;
  kind: "catalog" | "publicity";
  hasLink: boolean;
  variantId: string | null;
  title: string;
  body: string;
  image: string | null;
  label: string;
  destination: string;
  start: string;
  end: string;
};

function toDraft(ad: Announcement, timezone: string): Draft {
  return {
    id: ad.id,
    editing: true,
    kind: ad.offer_linked ? "catalog" : "publicity",
    hasLink: !!ad.destination && validDestination(ad.destination),
    variantId: ad.variant_id,
    title: ad.title,
    body: ad.body,
    image: ad.image_url,
    label: ad.button_label,
    destination: ad.destination ?? "",
    start: wallTime(ad.starts_at, timezone),
    end: wallTime(ad.ends_at, timezone),
  };
}

const filters = {
  all: "Todos",
  active: "Activos",
  scheduled: "Programados",
  paused: "Pausados",
  draft: "Borradores",
  expired: "Vencidos",
  archived: "Archivados",
  unavailable: "No disponibles",
} as const;

export function AnnouncementPanel({
  rows,
  products,
  timezone,
  currency,
  now,
}: {
  rows: Announcement[];
  products: Product[];
  timezone: string;
  currency: string;
  now: number;
}) {
  const [filter, setFilter] = useState<keyof typeof filters>("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<DisplayAnnouncement | null>(null);
  const [mobile, setMobile] = useState(false);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const byVariant = new Map(
    products.flatMap((product) => product.variants.map((variant) => [variant.id, { product, variant }] as const)),
  );
  const selection = byVariant.get(draft?.variantId ?? "");
  const searchText = search.trim().toLocaleLowerCase();
  const matchingProducts = products.filter(
    (product) =>
      product.id === selection?.product.id ||
      !searchText ||
      product.name.toLocaleLowerCase().includes(searchText) ||
      product.variants.some((variant) => variant.sku.toLocaleLowerCase().includes(searchText)),
  );
  const state = (row: Announcement) => {
    const variant = byVariant.get(row.variant_id ?? "")?.variant;
    return announcementStatus(
      row,
      now,
      !!variant?.in_stock && (!row.requires_discount || (variant.compare_at_price ?? 0) > variant.retail_price),
    );
  };
  const visibleRows = rows.filter((row) => filter === "all" || state(row) === filter);
  const current = draft && rows.find((row) => row.id === draft.id);

  function edit(row?: Announcement, kind: Draft["kind"] = "catalog") {
    setError("");
    setSearch("");
    setDraft(
      row
        ? toDraft(row, timezone)
        : {
            id: crypto.randomUUID(),
            editing: false,
            kind,
            hasLink: false,
            variantId: null,
            title: "",
            body: "",
            image: null,
            label: kind === "publicity" ? "Más información" : "Ver producto",
            destination: "",
            start: "",
            end: "",
          },
    );
  }

  function showPreview(value: Draft) {
    const linked = value.kind === "catalog";
    const selected = byVariant.get(value.variantId ?? "");
    const { product, variant } = selected ?? {};
    const discounted = !!variant && (variant.compare_at_price ?? 0) > variant.retail_price;
    const legacyDestination = validDestination(value.destination) ? value.destination : null;
    const destination = linked
      ? (legacyDestination ?? (product && variant ? `/producto/${product.slug}?presentacion=${variant.id}` : null))
      : value.hasLink
        ? legacyDestination
        : null;
    const label =
      linked && !legacyDestination && ["Ver producto", "Ver oferta"].includes(value.label)
        ? discounted
          ? "Ver oferta"
          : "Ver producto"
        : value.label.trim() || "Más información";
    setMobile(false);
    setPreview({
      id: value.id,
      title: value.title || product?.name || "Vista previa",
      body: value.body,
      image: value.image ?? product?.image_url ?? null,
      label,
      destination,
      price: variant?.retail_price ?? null,
      compareAt: variant?.compare_at_price ?? null,
      endsAt: null,
    });
  }

  function selectVariant(variantId: string | null) {
    const product = byVariant.get(variantId ?? "")?.product;
    setDraft(
      (value) =>
        value && {
          ...value,
          variantId,
          title: product?.name ?? "",
          image: null,
          destination: "",
          label: "Ver producto",
        },
    );
    setError("");
  }

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((currentDraft) => currentDraft && { ...currentDraft, [key]: value });
  }

  function save(publish: boolean) {
    if (!draft || pending || uploading) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await saveAnnouncement({ ...draft, publish });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setDraft(null);
        toast.success(publish ? "Anuncio publicado" : "Cambios guardados");
      } catch {
        setError("No se pudo confirmar el guardado. Intenta de nuevo.");
      }
    });
  }

  function act(id: string, operation: "pause" | "resume" | "archive") {
    startTransition(async () => {
      try {
        const result = await changeAnnouncementStatus(id, operation);
        if (result.ok) toast.success("Estado actualizado");
        else toast.error(result.error);
      } catch {
        toast.error("No se pudo confirmar el cambio de estado.");
      }
    });
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-3xl sm:text-4xl">Anuncios</h1>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => edit()} disabled={pending}>
            <Plus className="size-4" /> Anunciar producto del catálogo
          </Button>
          <Button variant="outline" onClick={() => edit(undefined, "publicity")} disabled={pending}>
            Crear publicidad
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-b pb-3" aria-label="Filtrar anuncios">
        {Object.entries(filters).map(([value, label]) => (
          <Button
            key={value}
            size="sm"
            variant="ghost"
            aria-pressed={filter === value}
            className={filter === value ? "border-b-2 border-b-amber-500" : ""}
            onClick={() => setFilter(value as keyof typeof filters)}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="p-3">Anuncio</th>
              <th className="p-3">Estado</th>
              <th className="p-3">Vigencia</th>
              <th className="p-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => {
              const image = row.image_url ?? byVariant.get(row.variant_id ?? "")?.product.image_url;
              const status = state(row);
              return (
                <tr key={row.id} className="border-b last:border-b-0">
                  <th scope="row" className="p-3">
                    <div className="flex items-center gap-3">
                      <span className="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-md bg-muted">
                        {image ? (
                          <Image src={image} alt="" fill sizes="48px" unoptimized className="object-cover" />
                        ) : (
                          <Megaphone className="size-5" />
                        )}
                      </span>
                      <span>
                        {row.title}
                        <Badge variant="outline" className="ml-2">
                          {row.offer_linked ? "Producto del catálogo" : "Publicidad"}
                        </Badge>
                      </span>
                    </div>
                  </th>
                  <td className="p-3">
                    <Badge variant={status === "active" ? "default" : "secondary"}>{statusLabels[status]}</Badge>
                  </td>
                  <td className="p-3 text-muted-foreground">
                    {row.starts_at ? formatDateTime(row.starts_at, timezone) : "Por definir"}
                    {row.ends_at && (
                      <>
                        <br />
                        {formatDateTime(row.ends_at, timezone)}
                      </>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="outline"
                          size="icon-sm"
                          disabled={pending}
                          aria-label={`Acciones de ${row.title}`}
                        >
                          <Ellipsis />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => edit(row)}>Editar</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => showPreview(toDraft(row, timezone))}>
                          Vista previa
                        </DropdownMenuItem>
                        {row.status === "published" && status !== "expired" && (
                          <DropdownMenuItem onSelect={() => act(row.id, "pause")}>Pausar</DropdownMenuItem>
                        )}
                        {["paused", "archived"].includes(row.status) && status !== "expired" && (
                          <DropdownMenuItem onSelect={() => act(row.id, "resume")}>Reactivar</DropdownMenuItem>
                        )}
                        {row.status !== "archived" && (
                          <DropdownMenuItem onSelect={() => act(row.id, "archive")}>Archivar</DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              );
            })}
            {!visibleRows.length && (
              <tr>
                <td colSpan={4} className="p-6 text-center text-muted-foreground">
                  No hay anuncios en este estado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Sheet
        open={!!draft && !preview}
        onOpenChange={(open) => {
          if (!open && !pending && !uploading && !preview) setDraft(null);
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="font-heading text-2xl">
              {draft?.editing
                ? "Editar anuncio"
                : draft?.kind === "catalog"
                  ? "Anunciar producto del catálogo"
                  : "Crear publicidad"}
            </SheetTitle>
          </SheetHeader>
          {draft && (
            <form
              className="space-y-4 px-4 pb-6"
              onSubmit={(event) => {
                event.preventDefault();
                save(false);
              }}
            >
              {draft.kind === "catalog" ? (
                <>
                  <label className="grid gap-1 text-sm">
                    Buscar producto
                    <Input value={search} onChange={(event) => setSearch(event.target.value)} />
                  </label>
                  <label className="grid gap-1 text-sm">
                    Producto del catálogo
                    <select
                      className="min-h-10 rounded-md border bg-background px-3"
                      value={selection?.product.id ?? ""}
                      onChange={(event) => {
                        const product = products.find(({ id }) => id === event.target.value);
                        selectVariant(product ? (defaultVariant(product)?.id ?? null) : null);
                      }}
                    >
                      <option value="">
                        {draft.editing && !selection ? "Producto no disponible" : "Selecciona un producto"}
                      </option>
                      {matchingProducts.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {matchingProducts.length === 0 && (
                    <p className="text-sm text-muted-foreground">No hay productos para esa búsqueda.</p>
                  )}
                  {selection && selection.product.variants.length > 1 && (
                    <label className="grid gap-1 text-sm">
                      Presentación
                      <select
                        className="min-h-10 rounded-md border bg-background px-3"
                        value={selection.variant.id}
                        onChange={(event) => selectVariant(event.target.value)}
                      >
                        {selection.product.variants.map((variant) => (
                          <option key={variant.id} value={variant.id}>
                            {variantLabel(variant)} · {variant.sku} · {formatMoney(variant.retail_price, currency)}
                            {variant.in_stock ? "" : " (agotado)"}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              ) : (
                <>
                  <label className="grid gap-1 text-sm">
                    Título
                    <Input
                      required
                      maxLength={120}
                      value={draft.title}
                      onChange={(event) => change("title", event.target.value)}
                    />
                  </label>
                  <ImageUpload
                    value={draft.image}
                    onChange={(image) => change("image", image)}
                    onBusyChange={setUploading}
                    folder="announcements"
                    label="Imagen del anuncio"
                  />
                  <label className="grid gap-1 text-sm">
                    Texto breve (opcional)
                    <Textarea
                      maxLength={400}
                      value={draft.body}
                      onChange={(event) => change("body", event.target.value)}
                    />
                  </label>
                  <label className="flex items-center gap-3 text-sm">
                    <Switch
                      checked={draft.hasLink}
                      onCheckedChange={(hasLink) => {
                        setDraft(
                          (currentDraft) =>
                            currentDraft && {
                              ...currentDraft,
                              hasLink,
                              destination: hasLink ? currentDraft.destination : "",
                            },
                        );
                      }}
                    />
                    Agregar enlace externo
                  </label>
                  {draft.hasLink && (
                    <>
                      <label className="grid gap-1 text-sm">
                        Enlace externo
                        <Input
                          required
                          maxLength={2048}
                          placeholder="https://"
                          value={draft.destination}
                          onChange={(event) => change("destination", event.target.value)}
                        />
                      </label>
                      <label className="grid gap-1 text-sm">
                        Texto del botón
                        <Input
                          maxLength={40}
                          value={draft.label}
                          onChange={(event) => change("label", event.target.value)}
                        />
                      </label>
                    </>
                  )}
                </>
              )}
              <details className="space-y-3">
                <summary className="cursor-pointer text-sm font-medium">Opciones adicionales</summary>
                <fieldset className="grid gap-3 sm:grid-cols-2">
                  <legend className="mb-2 text-sm font-medium">Vigencia ({timezone})</legend>
                  <label className="grid gap-1 text-sm">
                    Inicio
                    <Input
                      type="datetime-local"
                      value={draft.start}
                      onChange={(event) => change("start", event.target.value)}
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    Fin (opcional)
                    <Input
                      type="datetime-local"
                      value={draft.end}
                      onChange={(event) => change("end", event.target.value)}
                    />
                  </label>
                </fieldset>
              </details>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={uploading || pending}
                  onClick={() => showPreview(draft)}
                >
                  Vista previa
                </Button>
                <Button type="submit" variant="secondary" disabled={pending || uploading}>
                  {current ? "Guardar cambios" : "Guardar borrador"}
                </Button>
                {current?.status !== "published" || (current && state(current) === "expired") ? (
                  <Button type="button" onClick={() => save(true)} disabled={pending || uploading}>
                    {current && current.status !== "draft"
                      ? "Reactivar"
                      : draft.start && draft.start > wallTime(new Date(now).toISOString(), timezone)
                        ? "Programar"
                        : "Publicar ahora"}
                  </Button>
                ) : null}
              </div>
            </form>
          )}
        </SheetContent>
      </Sheet>
      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent
          aria-describedby={undefined}
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[48rem]"
        >
          <DialogTitle>Vista previa del anuncio</DialogTitle>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={!mobile ? "default" : "outline"}
              onClick={() => setMobile(false)}
              aria-pressed={!mobile}
            >
              PC
            </Button>
            <Button
              size="sm"
              variant={mobile ? "default" : "outline"}
              onClick={() => setMobile(true)}
              aria-pressed={mobile}
            >
              Móvil
            </Button>
          </div>
          {preview && (
            <div className={`mx-auto w-full overflow-hidden rounded-lg border ${mobile ? "max-w-xs" : ""}`}>
              <AnnouncementCard
                ad={preview}
                currency={currency}
                title={<h3 className={styles.title}>{preview.title}</h3>}
                action={preview.destination && <span className={styles.cta}>{preview.label}</span>}
                dismiss={
                  <button type="button" className={styles.dismiss} onClick={() => setPreview(null)}>
                    Seguir explorando
                  </button>
                }
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
