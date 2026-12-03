"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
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
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  folder: string;
  label: string;
  className?: string;
  accept?: string;
  maxSide?: number;
  round?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await uploadPublicImage(file, folder, { maxSide }));
      toast.success("Imagen subida");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-3">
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
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {busy && <Loader2 className="size-4 animate-spin" />} {value ? "Cambiar" : "Subir imagen"}
          </Button>
          {value && (
            <Button type="button" variant="ghost" className="min-h-11 gap-1" onClick={() => onChange(null)}>
              <X className="size-4" /> Quitar
            </Button>
          )}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="sr-only"
        aria-label={label}
        onChange={(e) => onFile(e.target.files?.[0])}
      />
    </div>
  );
}
