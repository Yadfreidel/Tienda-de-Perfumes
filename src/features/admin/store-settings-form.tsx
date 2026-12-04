"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { SOCIAL_META } from "@/components/icons/social";
import { ImageUpload } from "@/components/image-upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { normalizeSettings } from "@/features/tienda/normalize";
import type { SocialKey, StoreSettings } from "@/features/tienda/types";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { saveStoreSettings } from "./actions";
import { storeSettingsSchema } from "./schemas";

export function StoreSettingsForm() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["store-settings-admin"],
    queryFn: async () => {
      const { data, error } = await getBrowserSupabase().from("store_settings").select("*").eq("id", 1).single();
      if (error) throw error;
      return normalizeSettings(data);
    },
  });
  if (isLoading)
    return (
      <div role="status" className="space-y-3">
        <p>Cargando datos de la tienda…</p>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  if (error || !data)
    return (
      <p role="alert" className="text-destructive">
        No se pudo cargar la configuración.
      </p>
    );
  return <Inner initial={data} />;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <Label className="grid gap-2 leading-normal">
      <span>{label}</span>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </Label>
  );
}

function Inner({ initial }: { initial: StoreSettings }) {
  const [s, setS] = useState<StoreSettings>(initial);
  const [paymentText, setPaymentText] = useState(initial.payment_methods.join(", "));
  const [saved, setSaved] = useState(initial);
  const [tab, setTab] = useState("negocio");
  const [saveMessage, setSaveMessage] = useState<{ text: string; error: boolean } | null>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof StoreSettings>(k: K, v: StoreSettings[K]) => setS((p) => ({ ...p, [k]: v }));
  const text = (k: keyof StoreSettings) => ({
    value: (s[k] as string | null) ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k, e.target.value as never),
  });

  function save() {
    setSaveMessage(null);
    const payload = {
      ...s,
      payment_methods: paymentText
        .split(",")
        .map((method) => method.trim())
        .filter(Boolean),
      social_links: Object.fromEntries(Object.entries(s.social_links).map(([k, v]) => [k, v ?? ""])),
      free_shipping_over:
        s.free_shipping_over === null || Number.isNaN(s.free_shipping_over) ? null : s.free_shipping_over,
    };
    const parsed = storeSettingsSchema.safeParse(payload);
    if (!parsed.success) {
      setSaveMessage({ text: parsed.error.issues[0]?.message ?? "Revisa los datos.", error: true });
      return;
    }
    start(async () => {
      const r = await saveStoreSettings(payload);
      if (r.ok) {
        setSaved(payload);
        setSaveMessage({ text: "Configuración guardada.", error: false });
        toast.success("Configuración guardada.");
      } else {
        setSaveMessage({ text: r.error, error: true });
      }
    });
  }

  const contactExamples = [
    saved.whatsapp_number.replace(/\D/g, "") === "18090000000" && "WhatsApp",
    saved.phone?.replace(/\D/g, "") === "8090000000" && "teléfono",
    saved.email?.toLowerCase() === "contacto@ejemplo.com" && "correo",
    saved.address === "Av. Ejemplo #7, Santo Domingo, República Dominicana" && "dirección",
    saved.directions?.includes("(Dirección provisional)") && "indicaciones",
    saved.map_url === "https://www.google.com/maps?q=Santo+Domingo&output=embed" && "mapa",
  ].filter(Boolean);
  const genericSocial = Object.values(saved.social_links).some((url) =>
    /^https?:\/\/(?:www\.)?(?:instagram|facebook|tiktok)\.com\/?$/i.test(url?.trim() ?? ""),
  );
  const policies = [saved.policy_returns, saved.policy_warranty, saved.policy_privacy, saved.policy_terms];
  const checklist = [
    {
      label: "Contacto y ubicación",
      tab: "contacto",
      note: contactExamples.length
        ? `Datos de ejemplo: ${contactExamples.join(", ")}.`
        : !saved.address || !saved.whatsapp_number
          ? "Completa la dirección y el WhatsApp de pedidos."
          : "Verifica los datos antes de la demo.",
    },
    {
      label: "Redes",
      tab: "redes",
      note: genericSocial ? "Hay enlaces genéricos de ejemplo." : "Verifica los enlaces a tus perfiles.",
    },
    { label: "Entregas", tab: "entregas", note: "Revisa modalidades, zonas, tarifas y envío gratis." },
    {
      label: "Pagos",
      tab: "pagos",
      note: saved.bank_accounts.some((account) => account.bank === "Banco Ejemplo")
        ? "Hay una cuenta bancaria de ejemplo."
        : "Verifica los métodos y las cuentas de transferencia.",
    },
    {
      label: "Políticas",
      tab: "politicas",
      note: policies.some((value) => value?.includes("(Texto provisional)"))
        ? "Hay textos marcados como provisionales."
        : policies.some((value) => !value?.trim())
          ? "Hay políticas sin completar."
          : "Revisa los textos publicados.",
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="commercial-checklist" className="rounded-xl border bg-card p-4 sm:p-6">
        <h2 id="commercial-checklist" className="text-lg font-semibold">
          Preparación comercial
        </h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {checklist.map((item) => (
            <li key={item.tab} className="rounded-lg border p-3">
              <button
                type="button"
                className="min-h-11 text-left font-medium underline underline-offset-4"
                onClick={() => {
                  setTab(item.tab);
                  requestAnimationFrame(() =>
                    tabs.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus(),
                  );
                }}
              >
                {item.label}
              </button>
              <p className="text-sm text-muted-foreground">{item.note}</p>
            </li>
          ))}
          <li className="rounded-lg border p-3">
            <Link
              className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
              href="/catalogo?q=Prueba"
            >
              Buscar «Prueba» en el catálogo público
            </Link>
            <p className="text-sm text-muted-foreground">Revisa los productos de demostración antes de publicarlos.</p>
          </li>
        </ul>
      </section>
      <Tabs ref={tabs} value={tab} onValueChange={setTab}>
        <TabsList className="h-auto! w-full flex-wrap justify-start gap-1 [&>[role=tab]]:min-h-11 [&>[role=tab]]:grow-0 [&>[role=tab]]:px-3">
          <TabsTrigger value="negocio">Negocio</TabsTrigger>
          <TabsTrigger value="contacto">Contacto</TabsTrigger>
          <TabsTrigger value="redes">Redes</TabsTrigger>
          <TabsTrigger value="entregas">Entregas</TabsTrigger>
          <TabsTrigger value="pagos">Pagos</TabsTrigger>
          <TabsTrigger value="contenido">Portada</TabsTrigger>
          <TabsTrigger value="politicas">Políticas</TabsTrigger>
          <TabsTrigger value="mayoreo">Mayoreo</TabsTrigger>
          <TabsTrigger value="facturacion">Facturación</TabsTrigger>
        </TabsList>

        <TabsContent value="negocio" className="mt-4 grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
          <Field label="Nombre del negocio">
            <Input className="h-11" {...text("business_name")} />
          </Field>
          <Field label="Eslogan">
            <Input className="h-11" {...text("slogan")} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Descripción">
              <Textarea rows={2} {...text("description")} />
            </Field>
          </div>
          <Field label="RNC">
            <Input className="h-11" {...text("rnc")} />
          </Field>
        </TabsContent>
        <TabsContent value="contacto" className="mt-4 grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
          <Field label="Teléfono">
            <Input className="h-11" type="tel" {...text("phone")} />
          </Field>
          <Field label="WhatsApp que recibe los pedidos" hint="Con código de país, solo números. Ej.: 18095550000">
            <Input className="h-11" inputMode="numeric" {...text("whatsapp_number")} />
          </Field>
          <Field label="Correo">
            <Input className="h-11" type="email" {...text("email")} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Dirección">
              <Input className="h-11" {...text("address")} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Indicaciones para llegar">
              <Textarea rows={2} {...text("directions")} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field
              label="Enlace del mapa (para insertar)"
              hint='En Google Maps: Compartir → Insertar un mapa → copia solo la dirección que está dentro de src="…"'
            >
              <Input className="h-11" {...text("map_url")} />
            </Field>
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <span className="text-sm font-medium">Fotos de la tienda</span>
            <div className="flex flex-wrap gap-4">
              {s.store_photos.map((src, i) => (
                <ImageUpload
                  key={src}
                  label={`Foto ${i + 1}`}
                  folder="store"
                  value={src}
                  onChange={(url) =>
                    set(
                      "store_photos",
                      url
                        ? s.store_photos.map((p, j) => (j === i ? url : p))
                        : s.store_photos.filter((_, j) => j !== i),
                    )
                  }
                />
              ))}
              {s.store_photos.length < 8 && (
                <ImageUpload
                  key={`new-${s.store_photos.length}`}
                  label="Agregar foto"
                  folder="store"
                  value={null}
                  onChange={(url) => url && set("store_photos", [...s.store_photos, url])}
                />
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="redes" className="mt-4 grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
          {(Object.keys(SOCIAL_META) as SocialKey[]).map((k) => (
            <Field key={k} label={SOCIAL_META[k].label}>
              <Input
                className="h-11"
                placeholder="https://"
                value={s.social_links[k] ?? ""}
                onChange={(e) => set("social_links", { ...s.social_links, [k]: e.target.value })}
              />
            </Field>
          ))}
        </TabsContent>

        <TabsContent value="entregas" className="mt-4 flex flex-col gap-4 rounded-xl border bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex min-h-11 items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              Retiro en tienda <Switch checked={s.pickup_enabled} onCheckedChange={(v) => set("pickup_enabled", v)} />
            </label>
            <label className="flex min-h-11 items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              Envío a domicilio{" "}
              <Switch checked={s.delivery_enabled} onCheckedChange={(v) => set("delivery_enabled", v)} />
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Zonas y costo de envío</span>
            {s.shipping_zones.map((z, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  className="h-11"
                  value={z.name}
                  placeholder="Zona"
                  aria-label="Nombre de zona"
                  onChange={(e) =>
                    set(
                      "shipping_zones",
                      s.shipping_zones.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                    )
                  }
                />
                <Input
                  className="h-11 w-32"
                  inputMode="decimal"
                  value={String(z.cost)}
                  aria-label="Costo"
                  onChange={(e) =>
                    set(
                      "shipping_zones",
                      s.shipping_zones.map((x, j) => (j === i ? { ...x, cost: Number(e.target.value) || 0 } : x)),
                    )
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label="Quitar zona"
                  onClick={() =>
                    set(
                      "shipping_zones",
                      s.shipping_zones.filter((_, j) => j !== i),
                    )
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-fit gap-2"
              onClick={() => set("shipping_zones", [...s.shipping_zones, { name: "", cost: 0 }])}
            >
              <Plus className="size-4" /> Zona
            </Button>
          </div>

          <Field label="Envío gratis desde (vacío = nunca)">
            <Input
              className="h-11 sm:w-48"
              inputMode="decimal"
              value={s.free_shipping_over ?? ""}
              onChange={(e) => set("free_shipping_over", e.target.value === "" ? null : Number(e.target.value))}
            />
          </Field>
        </TabsContent>
        <TabsContent value="pagos" className="mt-4 flex flex-col gap-4 rounded-xl border bg-card p-4">
          <Field
            label="Métodos de pago (separados por coma)"
            hint="Se muestran en Contacto y al finalizar el pedido. Los pedidos web se coordinan por WhatsApp."
          >
            <Input className="h-11" value={paymentText} onChange={(e) => setPaymentText(e.target.value)} />
          </Field>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Cuentas para transferencias</span>
            {s.bank_accounts.map((b, i) => (
              <div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_1fr_120px_auto]">
                {(["bank", "holder", "number", "type"] as const).map((k) => (
                  <Input
                    key={k}
                    className="h-11"
                    placeholder={{ bank: "Banco", holder: "Titular", number: "Número", type: "Tipo" }[k]}
                    aria-label={
                      { bank: "Banco", holder: "Titular", number: "Número de cuenta", type: "Tipo de cuenta" }[k]
                    }
                    value={b[k]}
                    onChange={(e) =>
                      set(
                        "bank_accounts",
                        s.bank_accounts.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)),
                      )
                    }
                  />
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label="Quitar cuenta"
                  onClick={() =>
                    set(
                      "bank_accounts",
                      s.bank_accounts.filter((_, j) => j !== i),
                    )
                  }
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-fit gap-2"
              onClick={() =>
                set("bank_accounts", [
                  ...s.bank_accounts,
                  { bank: "", holder: s.business_name, number: "", type: "Ahorros" },
                ])
              }
            >
              <Plus className="size-4" /> Cuenta
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="contenido" className="mt-4 grid gap-4 rounded-xl border bg-card p-4">
          <Field label="Mensaje de aviso superior" hint='Ej.: "Envío gratis sobre RD$ 5,000". Vacío para ocultarlo.'>
            <Input className="h-11" {...text("announcement")} />
          </Field>
          <Field label="Título de portada">
            <Input className="h-11" {...text("hero_title")} />
          </Field>
          <Field label="Subtítulo de portada">
            <Input className="h-11" {...text("hero_subtitle")} />
          </Field>
        </TabsContent>

        <TabsContent value="politicas" className="mt-4 grid gap-4 rounded-xl border bg-card p-4">
          <Field label="Cambios y devoluciones">
            <Textarea rows={4} {...text("policy_returns")} />
          </Field>
          <Field label="Garantía">
            <Textarea rows={4} {...text("policy_warranty")} />
          </Field>
          <Field label="Privacidad">
            <Textarea rows={4} {...text("policy_privacy")} />
          </Field>
          <Field label="Términos y condiciones">
            <Textarea rows={4} {...text("policy_terms")} />
          </Field>
        </TabsContent>

        <TabsContent value="mayoreo" className="mt-4 grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
          <Field label="Cantidad mínima de un pedido mayorista">
            <Input
              className="h-11"
              inputMode="numeric"
              value={String(s.wholesale_min_qty)}
              onChange={(e) => set("wholesale_min_qty", Number(e.target.value) || 1)}
            />
          </Field>
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg border p-3 text-sm">
            <span>
              Mostrar precios mayoristas a todos
              <span className="block text-xs text-muted-foreground">
                Por defecto solo los ven mayoristas aprobados.
              </span>
            </span>
            <Switch checked={s.wholesale_public} onCheckedChange={(v) => set("wholesale_public", v)} />
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Las solicitudes y las cuentas mayoristas se administran desde Clientes y mayoreo.
          </p>
        </TabsContent>
        <TabsContent value="facturacion" className="mt-4 grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
          <Field label="ITBIS (%)" hint="Se desglosa en cada factura.">
            <Input
              className="h-11"
              inputMode="decimal"
              value={String(s.tax_rate)}
              onChange={(e) => set("tax_rate", Number(e.target.value.replace(",", ".")) || 0)}
            />
          </Field>
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg border p-3 text-sm">
            <span>
              Los precios ya incluyen ITBIS
              <span className="block text-xs text-muted-foreground">
                Si lo desactivas, el impuesto se suma al total de la factura.
              </span>
            </span>
            <Switch checked={s.prices_include_tax} onCheckedChange={(v) => set("prices_include_tax", v)} />
          </label>
          <Field label="Ancho de la impresora de tickets">
            <Select value={String(s.ticket_width)} onValueChange={(v) => set("ticket_width", v === "58" ? 58 : 80)}>
              <SelectTrigger className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="80">80 mm</SelectItem>
                <SelectItem value="58">58 mm</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Mensaje al pie del ticket">
            <Input className="h-11" maxLength={200} {...text("ticket_footer")} />
          </Field>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Los comprobantes fiscales (NCF / e-CF) se integrarán más adelante con un proveedor autorizado; las facturas
            ya guardan el RNC del cliente y el tipo de comprobante.
          </p>
        </TabsContent>
      </Tabs>

      <div className="sticky bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+0.5rem)] z-10 flex flex-wrap items-center justify-end gap-3 rounded-lg border bg-card p-3 lg:bottom-4">
        {saveMessage && (
          <p
            role={saveMessage.error ? "alert" : "status"}
            className={saveMessage.error ? "text-sm text-destructive" : "text-sm"}
          >
            {saveMessage.text}
          </p>
        )}
        <Button size="lg" className="min-h-12 w-full sm:w-auto" onClick={save} disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />} {pending ? "Guardando cambios…" : "Guardar cambios"}
        </Button>
      </div>
    </div>
  );
}
