import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { SOCIAL_META } from "@/components/icons/social";
import { formatPhone, toWhatsAppNumber } from "@/lib/format/phone";
import type { SocialKey, StoreSettings } from "./types";

export function StoreFooter({ settings, logoUrl }: { settings: StoreSettings; logoUrl: string | null }) {
  const socials = { ...settings.social_links };
  if (!socials.whatsapp && settings.whatsapp_number) {
    socials.whatsapp = `https://wa.me/${toWhatsAppNumber(settings.whatsapp_number)}`;
  }
  const entries = Object.entries(socials) as [SocialKey, string][];

  return (
    <footer className="mt-16 border-t bg-card/40">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-3">
          <Logo logoUrl={logoUrl} name={settings.business_name} size={48} />
          {settings.slogan && (
            <p className="font-heading text-sm tracking-[0.3em] text-muted-foreground uppercase">{settings.slogan}</p>
          )}
          {settings.description && <p className="text-sm text-muted-foreground">{settings.description}</p>}
        </div>

        <div>
          <h2 className="mb-3 text-sm tracking-widest uppercase">Tienda</h2>
          <ul className="grid gap-2 text-sm text-muted-foreground">
            <li>
              <Link className="hover:text-foreground" href="/catalogo">
                Catálogo
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/catalogo?orden=vendidos">
                Lo más vendido
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/catalogo?decants=1">
                Decants
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/mayoreo">
                Mayoreo
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/cuenta">
                Mi cuenta
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="mb-3 text-sm tracking-widest uppercase">Información</h2>
          <ul className="grid gap-2 text-sm text-muted-foreground">
            <li>
              <Link className="hover:text-foreground" href="/contacto">
                Contacto y horario
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/politicas#cambios">
                Cambios y garantía
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/politicas#privacidad">
                Privacidad
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/politicas#terminos">
                Términos
              </Link>
            </li>
          </ul>
        </div>

        <div className="flex flex-col gap-3">
          <h2 className="text-sm tracking-widest uppercase">Contacto</h2>
          {settings.address && <p className="text-sm text-muted-foreground">{settings.address}</p>}
          {settings.phone && (
            <a className="text-sm text-muted-foreground hover:text-foreground" href={`tel:${settings.phone}`}>
              {formatPhone(settings.phone)}
            </a>
          )}
          {entries.length > 0 && (
            <ul className="flex flex-wrap gap-1" aria-label="Redes sociales">
              {entries.map(([key, url]) => {
                const { label, Icon } = SOCIAL_META[key];
                return (
                  <li key={key}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={label}
                      className="grid size-11 place-items-center rounded-full border text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
                    >
                      <Icon className="size-5" />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      <div className="border-t py-4 text-center text-xs text-muted-foreground">
        © {settings.business_name}
        {settings.rnc ? ` · RNC ${settings.rnc}` : ""}
      </div>
    </footer>
  );
}
