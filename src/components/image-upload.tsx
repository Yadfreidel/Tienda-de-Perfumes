"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { ProductPhotoEditor } from "@/components/product-photo-editor";
import { Button } from "@/components/ui/button";
import { uploadPublicImage } from "@/features/uploads/upload-image";
import { cn } from "@/lib/utils";

export function ImageUpload({
  value,
  onChange,
  folder,
  label,
  className,
  accept = "image/png,image/jpeg,image/webp",
  maxSide,
  round = false,
  editPhoto = false,
  quickUpload = false,
  onBusyChange,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  folder: string;
  label: string;
  className?: string;
  accept?: string;
  maxSide?: number;
  round?: boolean;
  editPhoto?: boolean;
  quickUpload?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [originalPhoto, setOriginalPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  function setUploading(value: boolean) {
    onBusyChange?.(value);
    setBusy(value);
  }

  async function upload(file: File, rememberOriginal = false) {
    setUploading(true);
    setError(null);
    try {
      onChange(await uploadPublicImage(file, folder, { maxSide }));
      if (rememberOriginal) setOriginalPhoto(file);
      toast.success("Imagen subida");
      return true;
    } catch (e) {
      const message = (e as Error).message;
      if (quickUpload) setError(message);
      else toast.error(message);
      return false;
    } finally {
      setUploading(false);
    }
  }

  async function adjustPhoto() {
    if (!value) return;
    if (originalPhoto) {
      setSelectedPhoto(originalPhoto);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const response = await fetch(value);
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      setSelectedPhoto(new File([blob], "foto-del-perfume", { type: blob.type }));
    } catch {
      setError("No se pudo abrir la foto para ajustarla. Puedes elegir el archivo de nuevo.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <span className="text-sm font-medium">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        <div
          className={cn(
            "relative grid size-24 shrink-0 place-items-center overflow-hidden border bg-muted",
            round ? "rounded-full" : "rounded-lg",
          )}
        >
          {value ? (
            <Image
              src={value}
              alt={label}
              fill
              sizes="96px"
              className="object-cover"
              unoptimized={value.endsWith(".svg")}
            />
          ) : (
            <ImagePlus className="size-6 text-muted-foreground" />
          )}
        </div>
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy || !!selectedPhoto}
            onClick={() => input.current?.click()}
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            {busy ? "Procesando imagen…" : value ? (quickUpload ? "Cambiar imagen" : "Cambiar") : "Subir imagen"}
          </Button>
          {quickUpload && editPhoto && value && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => void adjustPhoto()}
            >
              Ajustar imagen
            </Button>
          )}
          {value && (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 gap-1"
              disabled={busy}
              onClick={() => {
                onChange(null);
                setOriginalPhoto(null);
                setError(null);
              }}
            >
              <X className="size-4" /> Quitar
            </Button>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept={accept}
        className="sr-only"
        aria-label={label}
        disabled={busy || !!selectedPhoto}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          if (editPhoto && !quickUpload) setSelectedPhoto(file);
          else void upload(file, quickUpload && editPhoto);
        }}
      />
      {selectedPhoto && (
        <ProductPhotoEditor
          file={selectedPhoto}
          onClose={() => setSelectedPhoto(null)}
          onUpload={(file) => upload(file)}
        />
      )}
    </div>
  );
}
