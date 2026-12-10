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
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format/datetime";
import { AnnouncementCard } from "./announcement-card";
import { changeAnnouncementStatus, saveAnnouncement } from "./actions";
import {
  announcementStatus,
  statusLabels,
  validExternalDestination,
  wallTime,
  type Announcement,
  type DisplayAnnouncement,
} from "./model";
import styles from "./announcement.module.css";

type Offer = {
  id: string;
  title: string;
  image: string | null;
  destination: string;
  price: number;
  compareAt: number;
  available: boolean;
};
type Draft = {
  id: string;
  editing: boolean;
  external: boolean;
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
    external: !ad.offer_linked && validExternalDestination(ad.destination ?? ""),
    variantId: ad.variant_id ?? (ad.offer_linked ? "deleted" : null),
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
  unavailable: "Sin oferta disponible",
} as const;

export function AnnouncementPanel({
  rows,
  offers,
  timezone,
  currency,
  now,
}: {
  rows: Announcement[];
  offers: Offer[];
  timezone: string;
  currency: string;
  now: number;
}) {
  const [filter, setFilter] = useState<keyof typeof filters>("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [preview, setPreview] = useState<DisplayAnnouncement | null>(null);
  const [mobile, setMobile] = useState(false);
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const offerById = new Map(offers.map((offer) => [offer.id, offer]));
  const state = (row: Announcement) =>
    announcementStatus(row, now, offerById.get(row.variant_id ?? "")?.available ?? false);
  const visibleRows = rows.filter((row) => filter === "all" || state(row) === filter);
  const current = draft && rows.find((row) => row.id === draft.id);

  function edit(row?: Announcement, external = false) {
    setError("");
    setDraft(
      row
        ? toDraft(row, timezone)
        : {
            id: crypto.randomUUID(),
            editing: false,
            external,
            variantId: null,
            title: "",
            body: "",
            image: null,
            label: external ? "Más información" : "Ver oferta",
            destination: "",
            start: external ? "" : wallTime(new Date().toISOString(), timezone),
            end: "",
          },
    );
  }

  function showPreview(value: Draft) {
    const offer = offerById.get(value.variantId ?? "");
    setMobile(false);
    setPreview({
      id: value.id,
      title: value.title || offer?.title || "Vista previa",
      body: value.body,
      image: value.image ?? offer?.image ?? null,
      label: value.label.trim() || (value.external ? "Más información" : "Ver oferta"),
      destination: value.destination || offer?.destination || "/catalogo",
      price: offer?.price ?? null,
      compareAt: offer?.compareAt ?? null,
      endsAt: null,
    });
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
          <Button onClick={() => edit(undefined, true)} disabled={pending}>
            <Plus className="size-4" /> Nuevo anuncio externo
          </Button>
          <Button variant="outline" onClick={() => edit()} disabled={pending}>
            Nuevo anuncio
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
              const offer = offerById.get(row.variant_id ?? "");
              const image = row.image_url ?? offer?.image;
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
                        {!row.offer_linked && validExternalDestination(row.destination ?? "") && (
                          <Badge variant="outline" className="ml-2">
                            Externo
                          </Badge>
                        )}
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
              {draft?.editing ? "Editar anuncio" : draft?.external ? "Nuevo anuncio externo" : "Nuevo anuncio"}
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
              {!draft.external && (
                <label className="grid gap-1 text-sm">
                  Oferta vinculada
                  <select
                    className="min-h-10 rounded-md border bg-background px-3"
                    value={draft.variantId ?? ""}
                    onChange={(event) => change("variantId", event.target.value || null)}
                  >
                    <option value="">Anuncio general</option>
                    {draft.variantId === "deleted" && <option value="deleted">Presentación eliminada</option>}
                    {draft.variantId && draft.variantId !== "deleted" && !offerById.has(draft.variantId) && (
                      <option value={draft.variantId}>Oferta sin descuento vigente</option>
                    )}
                    {offers.map((offer) => (
                      <option key={offer.id} value={offer.id}>
                        {offer.title}
                        {offer.available ? "" : " (no disponible)"}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {draft.variantId === "deleted" && (
                <p className="text-sm text-muted-foreground">
                  Selecciona otra oferta para reemplazar la presentación eliminada.
                </p>
              )}
              <label className="grid gap-1 text-sm">
                Título del anuncio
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
              {!!draft.variantId && !draft.image && (
                <p className="text-xs text-muted-foreground">Se usará la imagen del producto.</p>
              )}
              <label className="grid gap-1 text-sm">
                {draft.external ? "Enlace externo HTTPS" : "Destino del botón"}
                <Input
                  maxLength={2048}
                  type={draft.external ? "url" : "text"}
                  required={draft.external}
                  placeholder={draft.external ? "https://" : draft.variantId ? "Ficha de la oferta" : "/catalogo"}
                  value={draft.destination}
                  onChange={(event) => change("destination", event.target.value)}
                />
              </label>
              <details open={!draft.external} className="space-y-3">
                <summary className="cursor-pointer text-sm font-medium">Opciones adicionales</summary>
                <label className="grid gap-1 text-sm">
                  Descripción
                  <Textarea
                    maxLength={400}
                    value={draft.body}
                    onChange={(event) => change("body", event.target.value)}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  Texto del botón
                  <Input maxLength={40} value={draft.label} onChange={(event) => change("label", event.target.value)} />
                </label>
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
                <Button type="button" variant="outline" disabled={uploading || pending} onClick={() => showPreview(draft)}>
                  Vista previa
                </Button>
                <Button type="submit" variant="secondary" disabled={pending || uploading}>
                  {current ? "Guardar cambios" : "Guardar borrador"}
                </Button>
                {current?.status !== "published" || (current && state(current) === "expired") ? (
                  <Button type="button" onClick={() => save(true)} disabled={pending || uploading}>
                    {current && current.status !== "draft"
                      ? "Reactivar"
                      : draft.external
                        ? draft.start && draft.start > wallTime(new Date(now).toISOString(), timezone)
                          ? "Programar"
                          : "Publicar ahora"
                        : "Publicar"}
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
                action={<span className={styles.cta}>{preview.label}</span>}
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
