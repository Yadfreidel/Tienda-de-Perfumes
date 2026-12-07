"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, RotateCcw, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

function drawPhoto(canvas: HTMLCanvasElement, image: ImageBitmap, rotation: number, zoom: number, maxSide: number) {
  const sideways = rotation % 2 !== 0;
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = image.width * scale;
  const height = image.height * scale;
  canvas.width = Math.max(1, Math.round(sideways ? height : width));
  canvas.height = Math.max(1, Math.round(sideways ? width : height));

  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo procesar la imagen");
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((rotation * Math.PI) / 2);
  context.scale(zoom, zoom);
  context.drawImage(image, -width / 2, -height / 2, width, height);
}

export function ProductPhotoEditor({
  file,
  onClose,
  onUpload,
}: {
  file: File;
  onClose: () => void;
  onUpload: (file: File) => Promise<boolean>;
}) {
  const preview = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let decoded: ImageBitmap | undefined;
    createImageBitmap(file)
      .then((bitmap) => {
        decoded = bitmap;
        if (active) setImage(bitmap);
        else bitmap.close();
      })
      .catch(() => {
        if (active) setError("No se pudo abrir la vista previa de esta imagen.");
      });

    return () => {
      active = false;
      decoded?.close();
    };
  }, [file]);

  useEffect(() => {
    if (image && preview.current) drawPhoto(preview.current, image, rotation, zoom / 100, 480);
  }, [image, rotation, zoom]);

  async function upload(edited: boolean) {
    setBusy(true);
    try {
      let photo = file;
      if (edited && image) {
        const canvas = document.createElement("canvas");
        drawPhoto(canvas, image, rotation, zoom / 100, 1600);
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((result) => (result ? resolve(result) : reject(new Error("No se pudo guardar la edición"))));
        });
        photo = new File([blob], "foto-editada.png", { type: "image/png" });
      }
      if (await onUpload(photo)) onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo guardar la edición.");
    } finally {
      setBusy(false);
    }
  }

  const edited = rotation !== 0 || zoom !== 100;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Foto del perfume</DialogTitle>
          <DialogDescription>Sube la foto original o ajusta el encuadre antes de subirla.</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-28 place-items-center rounded-lg border bg-muted p-2">
          <canvas
            ref={preview}
            role="img"
            aria-label="Vista previa de la foto"
            hidden={!image}
            className="max-h-[36dvh] max-w-full object-contain"
          />
          {!image && !error && <Loader2 className="size-5 animate-spin" aria-label="Cargando imagen" />}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <fieldset disabled={!image || busy} className="grid gap-3 disabled:opacity-60">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setRotation((value) => (value + 3) % 4)}>
              <RotateCcw /> Girar a la izquierda
            </Button>
            <Button type="button" variant="outline" onClick={() => setRotation((value) => (value + 1) % 4)}>
              <RotateCw /> Girar a la derecha
            </Button>
          </div>
          <Label htmlFor="product-photo-zoom">Acercar {zoom}%</Label>
          <input
            id="product-photo-zoom"
            type="range"
            min={100}
            max={250}
            step={5}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
            className="w-full accent-primary"
          />
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void upload(false)}>
            Subir original
          </Button>
          {edited && (
            <Button type="button" disabled={!image || busy} onClick={() => void upload(true)}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              Subir editada
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
