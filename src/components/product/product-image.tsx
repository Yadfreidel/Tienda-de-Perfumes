import Image from "next/image";
import { cn } from "@/lib/utils";

/** Foto del producto o, si no hay, un frasco ilustrado con la marca. */
export function ProductImage({
  src,
  alt,
  brand,
  className,
  sizes = "(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw",
  priority = false,
}: {
  src: string | null;
  alt: string;
  brand?: string | null;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  return (
    <div className={cn("relative aspect-square overflow-hidden bg-muted", className)}>
      {src ? (
        <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" />
      ) : (
        <div
          className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_50%_35%,var(--secondary),var(--muted)_70%)]"
          role="img"
          aria-label={alt}
        >
          <svg viewBox="0 0 100 120" className="h-3/5 text-primary/70" fill="none" aria-hidden>
            <path d="M38 6h24l-3 10H41L38 6Z" fill="currentColor" opacity=".55" />
            <rect x="42" y="16" width="16" height="12" rx="2" fill="currentColor" opacity=".8" />
            <rect x="22" y="28" width="56" height="84" rx="8" stroke="currentColor" strokeWidth="2.5" />
            <rect x="30" y="36" width="40" height="68" rx="4" fill="currentColor" opacity=".12" />
          </svg>
          {brand && (
            <span className="absolute right-0 bottom-3 left-0 truncate px-2 text-center font-heading text-[0.65rem] tracking-[0.25em] text-muted-foreground uppercase">
              {brand}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
