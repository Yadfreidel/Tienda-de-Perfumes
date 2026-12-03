import type { Metadata } from "next";
import Image from "next/image";
import { Clock, MapPin, Phone } from "lucide-react";
import { SOCIAL_META, WhatsAppIcon } from "@/components/icons/social";
import { Button } from "@/components/ui/button";
import { StatusBanner } from "@/features/horario/status-banner";
import { getHours, getStoreSettings } from "@/features/tienda/data";
import type { SocialKey } from "@/features/tienda/types";
import { formatClock, WEEKDAY_NAMES } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { formatPhone, toWhatsAppNumber } from "@/lib/format/phone";

export const metadata: Metadata = { title: "Contacto y horario" };

const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default async function ContactPage() {
  const [settings, hours] = await Promise.all([getStoreSettings(), getHours()]);
  const socials = Object.entries(settings.social_links) as [SocialKey, string][];
  const mapSrc = settings.map_url?.startsWith("https://") ? settings.map_url : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="mb-6 font-heading text-3xl tracking-wider">Contacto</h1>
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <section className="flex flex-col gap-3 rounded-xl border bg-card p-5">
            {settings.address && (
              <p className="flex gap-3">
                <MapPin className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <span>
                  {settings.address}
                  {settings.directions && (
                    <span className="block text-sm text-muted-foreground">{settings.directions}</span>
                  )}
                </span>
              </p>
            )}
            {settings.phone && (
              <a href={`tel:${settings.phone}`} className="flex min-h-11 items-center gap-3 hover:text-primary">
                <Phone className="size-5 shrink-0 text-primary" aria-hidden /> {formatPhone(settings.phone)}
              </a>
            )}
            <Button asChild size="lg" className="min-h-12 gap-2">
              <a
                href={`https://wa.me/${toWhatsAppNumber(settings.whatsapp_number)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <WhatsAppIcon className="size-5" /> Escríbenos por WhatsApp
              </a>
            </Button>
            {socials.length > 0 && (
              <ul className="flex flex-wrap gap-2" aria-label="Redes sociales">
                {socials.map(([key, url]) => {
                  const { label, Icon } = SOCIAL_META[key];
                  return (
                    <li key={key}>
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm hover:border-primary"
                      >
                        <Icon className="size-4" /> {label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="horario" className="rounded-xl border bg-card p-5">
            <h2 id="horario" className="mb-3 flex items-center gap-2 font-heading text-lg tracking-wider">
              <Clock className="size-5 text-primary" aria-hidden /> Horario
            </h2>
            <StatusBanner className="mb-4 rounded-lg" />
            <table className="w-full text-sm">
              <tbody>
                {ORDER.map((d) => {
                  const shifts = hours.weekly.filter((w) => w.weekday === d);
                  return (
                    <tr key={d} className="border-b last:border-0">
                      <th scope="row" className="py-2 text-left font-normal capitalize">
                        {WEEKDAY_NAMES[d]}
                      </th>
                      <td className="py-2 text-right text-muted-foreground">
                        {shifts.length === 0
                          ? "Cerrado"
                          : shifts.map((s) => `${formatClock(s.opens_at)} – ${formatClock(s.closes_at)}`).join(" · ")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {hours.specialDays.length > 0 && (
              <div className="mt-4">
                <h3 className="mb-2 text-sm font-medium">Días especiales</h3>
                <ul className="grid gap-1 text-sm text-muted-foreground">
                  {hours.specialDays.slice(0, 6).map((s) => (
                    <li key={s.date}>
                      {new Date(`${s.date}T12:00:00`).toLocaleDateString("es-DO", { day: "numeric", month: "long" })} ·{" "}
                      {s.label}:{" "}
                      {s.closed
                        ? "cerrado"
                        : s.shifts.map((x) => `${formatClock(x.opens)} – ${formatClock(x.closes)}`).join(", ")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {(settings.payment_methods.length > 0 || settings.bank_accounts.length > 0) && (
            <section aria-labelledby="pagos" className="rounded-xl border bg-card p-5">
              <h2 id="pagos" className="mb-3 font-heading text-lg tracking-wider">
                Formas de pago
              </h2>
              {settings.payment_methods.length > 0 && (
                <p className="mb-3 text-sm text-muted-foreground">{settings.payment_methods.join(" · ")}</p>
              )}
              <ul className="grid gap-2 text-sm">
                {settings.bank_accounts.map((b) => (
                  <li key={`${b.bank}-${b.number}`} className="rounded-lg border p-3">
                    <p className="font-medium">{b.bank}</p>
                    <p className="text-muted-foreground">
                      {b.type} · {b.number} · {b.holder}
                    </p>
                  </li>
                ))}
              </ul>
              {settings.shipping_zones.length > 0 && (
                <>
                  <h3 className="mt-4 mb-2 text-sm font-medium">Envíos</h3>
                  <ul className="grid gap-1 text-sm text-muted-foreground">
                    {settings.shipping_zones.map((z) => (
                      <li key={z.name} className="flex justify-between">
                        <span>{z.name}</span>
                        <span className="tabular-nums">{formatMoney(z.cost, settings.currency_symbol)}</span>
                      </li>
                    ))}
                  </ul>
                  {settings.free_shipping_over !== null && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Envío gratis desde {formatMoney(settings.free_shipping_over, settings.currency_symbol)}.
                    </p>
                  )}
                </>
              )}
            </section>
          )}
        </div>

        <div className="flex flex-col gap-4">
          {mapSrc && (
            <iframe
              src={mapSrc}
              title="Mapa de la tienda"
              className="aspect-square w-full rounded-xl border lg:aspect-[4/3]"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          )}
          {settings.store_photos.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {settings.store_photos.map((src) => (
                <div key={src} className="relative aspect-square overflow-hidden rounded-lg border">
                  <Image
                    src={src}
                    alt="Foto de la tienda"
                    fill
                    sizes="(min-width: 1024px) 25vw, 50vw"
                    className="object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
