"use client";

import Image from "next/image";
import { X, ZoomIn } from "lucide-react";
import { ProductImage } from "@/components/product/product-image";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function ProductGallery({
  image,
  gallery,
  name,
  brand,
}: {
  image: string | null;
  gallery: string[];
  name: string;
  brand: string | null;
}) {
  function photo(src: string | null, index: number) {
    const primary = index === 0;
    const label = primary ? name : `${name}, foto ${index + 1}`;
    const preview = (
      <ProductImage
        src={src}
        alt={label}
        brand={primary ? brand : undefined}
        priority={primary}
        sizes={primary ? "(min-width: 1024px) 50vw, 100vw" : "25vw"}
        className={cn("border", primary ? "rounded-2xl" : "rounded-lg")}
      />
    );

    if (!src) return preview;
    return (
      <Dialog key={index}>
        <DialogTrigger asChild>
          <button
            type="button"
            className="relative block w-full cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
            aria-label={`Ampliar imagen de ${label}`}
          >
            {preview}
            {primary && (
              <ZoomIn aria-hidden className="absolute right-3 bottom-3 size-10 rounded-full border bg-background p-2" />
            )}
          </button>
        </DialogTrigger>
        <DialogContent
          aria-describedby={undefined}
          className="max-w-[calc(100%-2rem)] gap-3 p-3 motion-reduce:animate-none sm:max-w-3xl sm:p-5"
          showCloseButton={false}
        >
          <div className="flex items-center justify-between gap-3">
            <DialogTitle>{label}</DialogTitle>
            <DialogClose asChild>
              <Button variant="ghost" size="icon" className="size-11 shrink-0" aria-label="Cerrar zoom">
                <X aria-hidden />
              </Button>
            </DialogClose>
          </div>
          <div className="relative h-[min(70dvh,44rem)] rounded-lg bg-muted">
            <Image src={src} alt={label} fill sizes="(min-width: 768px) 720px, 90vw" className="object-contain" />
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {photo(image, 0)}
      {gallery.length > 0 && (
        <div className="grid grid-cols-4 gap-2">{gallery.slice(0, 4).map((src, index) => photo(src, index + 1))}</div>
      )}
    </div>
  );
}
