import Image from "next/image";
import { Crown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Logo de la tienda. Usa el que se sube desde el panel (theme_settings.logo_url);
 * si aún no hay, muestra la marca en texto.
 */
export function Logo({
  logoUrl,
  name,
  className,
  size = 40,
  showName = true,
}: {
  logoUrl: string | null;
  name: string;
  className?: string;
  size?: number;
  showName?: boolean;
}) {
  const [first, ...rest] = name.split(" ");
  const short = name.replace(/\s*fragrances?$/i, "");
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      {logoUrl ? (
        <Image
          src={logoUrl}
          alt={name}
          width={size}
          height={size}
          className="rounded-full object-cover"
          style={{ width: size, height: size }}
          priority
        />
      ) : (
        <span
          className="grid place-items-center rounded-full border border-primary/40 bg-card"
          style={{ width: size, height: size }}
          aria-hidden
        >
          <Crown className="size-1/2 text-primary" strokeWidth={1.5} />
        </span>
      )}
      {showName && (
        <span className="flex flex-col leading-none">
          <span className="text-metal font-heading text-lg tracking-[0.18em] uppercase sm:text-xl">
            {short || first}
          </span>
          {/fragrances?$/i.test(name) && (
            <span className="mt-0.5 text-[0.6rem] tracking-[0.45em] text-muted-foreground uppercase">
              {rest.at(-1)}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
