"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CheckCircle2, Loader2, Lock, ShoppingBag } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/social";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CartLines } from "@/features/carrito/cart-lines";
import { cartTotals } from "@/features/carrito/cart-math";
import { useCart, useHydrated } from "@/features/carrito/store";
import { pricedWholesale, wholesaleProgress } from "@/features/mayoreo/cart";
import { useWholesaleCart } from "@/features/mayoreo/store";
import { statusText } from "@/features/horario/status-banner";
import { useStoreStatus } from "@/features/horario/status-provider";
import type { StoreSettings } from "@/features/tienda/types";
import { buildOrderMessage, buildWhatsAppUrl } from "@/features/whatsapp/order-message";
import { formatMoney, toCents } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { ORDER_ERRORS, orderRequestSchema, type CreatedOrder } from "./schema";
import { goToAzul } from "./azul-checkout";

type CheckoutSettings = Pick<
  StoreSettings,
  | "currency_symbol"
  | "pickup_enabled"
  | "delivery_enabled"
  | "shipping_zones"
  | "free_shipping_over"
  | "allow_scheduled_orders"
  | "address"
  | "payment_methods"
>;

type FieldErrors = Record<string, string>;

export function Checkout({
  settings,
  kind = "retail",
  wholesaleMinQty = 1,
  cardEnabled = false,
}: {
  settings: CheckoutSettings;
  kind?: "retail" | "wholesale";
  wholesaleMinQty?: number;
  cardEnabled?: boolean;
}) {
  const hydrated = useHydrated();
  const router = useRouter();
  const wholesale = kind === "wholesale";
  const retailItems = useCart((s) => s.items);
  const retailClear = useCart((s) => s.clear);
  const wItems = useWholesaleCart((s) => s.items);
  const wClear = useWholesaleCart((s) => s.clear);
  const wSetQty = useWholesaleCart((s) => s.setQty);
  const wRemove = useWholesaleCart((s) => s.remove);
  const items = wholesale ? pricedWholesale(wItems) : retailItems;
  const clear = wholesale ? wClear : retailClear;
  const progress = wholesale ? wholesaleProgress(wItems, wholesaleMinQty) : null;
  const backHref = wholesale ? "/mayoreo" : "/catalogo";
  const { status, now, hours } = useStoreStatus();

  const [method, setMethod] = useState<"pickup" | "delivery">(settings.pickup_enabled ? "pickup" : "delivery");
  const [zoneName, setZoneName] = useState<string>("");
  const [scheduled, setScheduled] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cardSubmitting, setCardSubmitting] = useState(false);
  const cardInFlight = useRef(false);
  const [created, setCreated] = useState<{ order: CreatedOrder; url: string } | null>(null);

  const zone = settings.shipping_zones.find((z) => z.name === zoneName);
  const totals = cartTotals(items, { method, zone, freeShippingOver: settings.free_shipping_over });
  const closed = status ? !status.abierto : false;
  const belowMin = Boolean(progress && progress.missingForMin > 0);
  const blocked = (closed && !(settings.allow_scheduled_orders && scheduled)) || belowMin;
  const money = (v: number) => formatMoney(v, settings.currency_symbol);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cardInFlight.current || submitting || blocked) return;
    await submitOrder(event.currentTarget, false);
  }

  async function submitOrder(element: HTMLFormElement, card: boolean) {
    const form = new FormData(element);
    const payload = {
      customer: {
        name: String(form.get("name") ?? ""),
        phone: String(form.get("phone") ?? ""),
        email: String(form.get("email") ?? ""),
      },
      delivery: {
        method,
        zone: method === "delivery" ? zoneName || undefined : undefined,
        address: method === "delivery" ? String(form.get("address") ?? "") || undefined : undefined,
      },
      notes: String(form.get("notes") ?? "") || undefined,
      items: items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
      scheduled: closed && scheduled,
      whatsapp_opt_in: form.get("whatsapp-opt-in") === "on",
      kind,
      website: String(form.get("website") ?? ""),
    };

    const parsed = orderRequestSchema.safeParse(payload);
    const fieldErrors: FieldErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) fieldErrors[issue.path.join(".")] ??= issue.message;
    }
    if (method === "delivery" && settings.shipping_zones.length > 0 && !zoneName) {
      fieldErrors["delivery.zone"] = "Elige la zona de envío";
    }
    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) {
      setFormError("Revisa los campos marcados.");
      return;
    }

    if (card && parsed.success) {
      cardInFlight.current = true;
      setCardSubmitting(true);
      setFormError(null);
      try {
        setFormError(await goToAzul(parsed.data, toCents(totals.total), router.push));
      } catch {
        setFormError(ORDER_ERRORS.server_error);
      } finally {
        cardInFlight.current = false;
        setCardSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    setFormError(null);
    // En PC se abre la pestaña ahora (gesto del usuario) para que el navegador no la bloquee.
    const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
    const popup = isDesktop ? window.open("", "_blank") : null;
    try {
      const res = await fetch("/api/pedidos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json().catch(() => ({}))) as {
        order?: CreatedOrder;
        error?: string;
        issues?: unknown;
      };
      if (!res.ok || !json.order) {
        popup?.close();
        if (json.error === "wholesale_min_qty" && typeof json.issues === "string") {
          setFormError(`El pedido mayorista mínimo es de ${json.issues} unidades.`);
        } else if (json.error === "out_of_stock" && typeof json.issues === "string") {
          setFormError(`No hay suficiente existencia de ${json.issues}. Ajusta la cantidad o quítalo del carrito.`);
        } else {
          setFormError(ORDER_ERRORS[json.error ?? "server_error"] ?? ORDER_ERRORS.server_error);
        }
        return;
      }
      const url = buildWhatsAppUrl(json.order.whatsapp_number, buildOrderMessage(json.order));
      setCreated({ order: json.order, url });
      clear();
      if (popup) popup.location.href = url;
      else window.location.assign(url);
    } catch {
      popup?.close();
      setFormError(ORDER_ERRORS.server_error);
    } finally {
      setSubmitting(false);
    }
  }

  if (created) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center gap-5 py-10 text-center" data-testid="order-created">
        <CheckCircle2 className="size-14 text-success" />
        <h1 className="font-heading text-2xl">¡Pedido {created.order.number} registrado!</h1>
        <p className="text-muted-foreground">
          Si WhatsApp no se abrió, pulsa el botón para enviarnos tu pedido. Te confirmaremos disponibilidad y entrega
          por ese medio.
        </p>
        <p className="text-lg font-semibold">Total: {money(created.order.total)}</p>
        <Button asChild size="lg" className="min-h-12 w-full gap-2 sm:w-auto">
          <a href={created.url} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon className="size-5" /> Enviar por WhatsApp
          </a>
        </Button>
        <Button asChild variant="ghost">
          <Link href={backHref}>Seguir comprando</Link>
        </Button>
      </div>
    );
  }

  if (!hydrated) {
    return <div className="h-96 animate-pulse rounded-xl bg-muted" aria-busy />;
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <ShoppingBag className="size-12 text-muted-foreground" />
        <h1 className="font-heading text-2xl">
          {wholesale ? "Tu pedido mayorista está vacío" : "Tu carrito está vacío"}
        </h1>
        <Button asChild>
          <Link href={backHref}>{wholesale ? "Ver catálogo mayorista" : "Ver catálogo"}</Link>
        </Button>
      </div>
    );
  }

  const err = (path: string) =>
    errors[path] ? (
      <p id={`${path}-error`} className="text-sm text-destructive">
        {errors[path]}
      </p>
    ) : null;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className={cn(
        "grid gap-8 lg:grid-cols-[1fr_400px]",
        !wholesale && "grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]",
      )}
    >
      <div className="flex flex-col gap-6">
        <section aria-labelledby="cart-title" className="rounded-xl border bg-card p-4">
          <h2 id="cart-title" className="mb-1 font-heading text-lg">
            Tu pedido
          </h2>
          <CartLines
            currencySymbol={settings.currency_symbol}
            source={wholesale ? { items, setQty: wSetQty, remove: wRemove } : undefined}
          />
        </section>

        <section
          aria-labelledby="data-title"
          className={cn("flex flex-col gap-4 rounded-xl border bg-card p-4", !wholesale && "sm:p-6")}
        >
          <h2 id="data-title" className={cn("font-heading text-lg", !wholesale && "border-b pb-3 text-xl")}>
            Tus datos
          </h2>
          <div className="grid gap-2">
            <Label htmlFor="name">Nombre completo</Label>
            <Input
              id="name"
              name="name"
              autoComplete="name"
              required
              className="h-11"
              aria-invalid={Boolean(errors["customer.name"])}
              aria-describedby={errors["customer.name"] ? "customer.name-error" : undefined}
            />
            {err("customer.name")}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="phone">Teléfono / WhatsApp</Label>
            <Input
              id="phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="809-000-0000"
              required
              className="h-11"
              aria-invalid={Boolean(errors["customer.phone"])}
            />
            {err("customer.phone")}
          </div>
          <label className="flex min-h-11 items-start gap-2 rounded-lg border bg-muted/35 p-3 text-sm">
            <input type="checkbox" name="whatsapp-opt-in" className="mt-0.5 size-4 shrink-0 accent-primary" />
            Acepto recibir por WhatsApp avisos de este pedido, la confirmación del pago y su comprobante.
          </label>
          <div className="grid gap-2">
            <Label htmlFor="email">
              Correo <span className="text-muted-foreground">(opcional)</span>
            </Label>
            <Input id="email" name="email" type="email" autoComplete="email" className="h-11" />
            {err("customer.email")}
          </div>
          {/* Campo trampa para bots: oculto para personas. */}
          <div className="hidden" aria-hidden>
            <label htmlFor="website">No llenar</label>
            <input id="website" name="website" tabIndex={-1} autoComplete="off" />
          </div>
        </section>

        <section
          aria-labelledby="delivery-title"
          className={cn("flex flex-col gap-4 rounded-xl border bg-card p-4", !wholesale && "sm:p-6")}
        >
          <h2 id="delivery-title" className={cn("font-heading text-lg", !wholesale && "border-b pb-3 text-xl")}>
            Entrega
          </h2>
          <RadioGroup
            value={method}
            onValueChange={(v) => setMethod(v as "pickup" | "delivery")}
            className="grid gap-2 sm:grid-cols-2"
            aria-label="Tipo de entrega"
          >
            {settings.pickup_enabled && (
              <Label
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3 has-[[data-state=checked]]:border-primary",
                  !wholesale && "has-[[data-state=checked]]:bg-primary/10",
                )}
              >
                <RadioGroupItem value="pickup" id="pickup" /> Retiro en tienda
              </Label>
            )}
            {settings.delivery_enabled && (
              <Label
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3 has-[[data-state=checked]]:border-primary",
                  !wholesale && "has-[[data-state=checked]]:bg-primary/10",
                )}
              >
                <RadioGroupItem value="delivery" id="delivery" /> Envío a domicilio
              </Label>
            )}
          </RadioGroup>
          {method === "pickup" && settings.address && (
            <p className="text-sm text-muted-foreground">Retira en: {settings.address}</p>
          )}
          {method === "delivery" && (
            <>
              {settings.shipping_zones.length > 0 && (
                <div className="grid gap-2">
                  <Label htmlFor="zone">Zona de envío</Label>
                  <Select value={zoneName} onValueChange={setZoneName}>
                    <SelectTrigger
                      id="zone"
                      className={cn("h-11 w-full", !wholesale && "min-w-0")}
                      aria-invalid={Boolean(errors["delivery.zone"])}
                    >
                      <SelectValue placeholder="Elige tu zona" />
                    </SelectTrigger>
                    <SelectContent>
                      {settings.shipping_zones.map((z) => (
                        <SelectItem key={z.name} value={z.name}>
                          {z.name} · {money(z.cost)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {err("delivery.zone")}
                </div>
              )}
              <div className="grid gap-2">
                <Label htmlFor="address">Dirección de entrega</Label>
                <Textarea
                  id="address"
                  name="address"
                  autoComplete="street-address"
                  rows={2}
                  aria-invalid={Boolean(errors["delivery.address"])}
                />
                {err("delivery.address")}
              </div>
            </>
          )}
          <div className="grid gap-2">
            <Label htmlFor="notes">
              Notas <span className="text-muted-foreground">(opcional)</span>
            </Label>
            <Textarea id="notes" name="notes" rows={2} maxLength={500} placeholder="Ej.: es para regalo" />
            {err("notes")}
          </div>
        </section>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
        <div
          className={cn("flex flex-col gap-3 rounded-xl border bg-card p-4", !wholesale && "border-primary/25 sm:p-6")}
        >
          <h2 className={cn("font-heading text-lg", !wholesale && "mb-1 text-xl")}>Resumen</h2>
          {progress && (
            <p className="rounded-md bg-muted p-2 text-xs" data-testid="wholesale-progress">
              {progress.units} unidades · precio mayorista según el total del pedido.
              {progress.missingForMin > 0
                ? ` Faltan ${progress.missingForMin} para el mínimo de ${progress.minQty}.`
                : progress.nextThreshold
                  ? ` Con ${progress.nextThreshold} o más bajas a la siguiente escala.`
                  : ""}
            </p>
          )}
          <dl className="grid gap-2 text-sm">
            <div className={cn("flex justify-between", !wholesale && "flex-wrap gap-x-3")}>
              <dt>Subtotal</dt>
              <dd className="tabular-nums" data-testid="checkout-subtotal">
                {money(totals.subtotal)}
              </dd>
            </div>
            {method === "delivery" && (
              <div className={cn("flex justify-between", !wholesale && "flex-wrap gap-x-3")}>
                <dt>Envío</dt>
                <dd className="tabular-nums">
                  {!zone && settings.shipping_zones.length > 0
                    ? "Elige zona"
                    : totals.shipping === 0
                      ? "Gratis"
                      : money(totals.shipping)}
                </dd>
              </div>
            )}
            <div
              className={cn(
                "flex justify-between border-t pt-2 text-base font-semibold",
                !wholesale && "flex-wrap items-baseline gap-x-3 pt-3 text-lg",
              )}
            >
              <dt>Total</dt>
              <dd className="tabular-nums" data-testid="checkout-total">
                {money(totals.total)}
              </dd>
            </div>
          </dl>
          {cardEnabled && (
            <>
              <Button
                type="button"
                size="lg"
                className="min-h-12 w-full"
                disabled={submitting || cardSubmitting}
                onClick={(event) => {
                  const form = event.currentTarget.form;
                  if (form && !cardInFlight.current && !submitting) void submitOrder(form, true);
                }}
              >
                {cardSubmitting && <Loader2 className="size-5 animate-spin" />}
                Pagar {formatMoney(totals.total, "RD$")} con tarjeta
              </Button>
              {closed && (
                <p className="text-sm text-muted-foreground">
                  Prepararemos tu pedido en el próximo horario de atención
                </p>
              )}
            </>
          )}
          {settings.free_shipping_over !== null && method === "delivery" && totals.shipping > 0 && (
            <p className="text-xs text-muted-foreground">Envío gratis desde {money(settings.free_shipping_over)}.</p>
          )}
          {settings.payment_methods.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {wholesale ? "Pagos" : "Métodos de pago indicados por la tienda"}: {settings.payment_methods.join(", ")}.
              {!wholesale && " Coordina el pago por WhatsApp."}
            </p>
          )}
        </div>

        {closed && status && now && (
          <Alert data-testid="checkout-closed">
            <Lock className="size-4" />
            <AlertTitle>{statusText(status, now, hours.timeZone)}</AlertTitle>
            <AlertDescription>
              {settings.allow_scheduled_orders
                ? "Puedes dejar tu pedido programado y lo atenderemos al abrir."
                : "Puedes armar tu carrito; el envío del pedido se habilita cuando abramos."}
            </AlertDescription>
          </Alert>
        )}
        {closed && settings.allow_scheduled_orders && (
          <Label className="flex min-h-11 items-center gap-3 rounded-lg border p-3">
            <Checkbox checked={scheduled} onCheckedChange={(v) => setScheduled(v === true)} />
            Programar mi pedido para cuando abramos
          </Label>
        )}

        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}

        <Button
          type="submit"
          size="lg"
          className={cn("min-h-12 w-full gap-2 text-base", !wholesale && "h-auto py-2 whitespace-normal")}
          disabled={submitting || cardSubmitting || blocked || !status}
          data-testid="send-order"
        >
          {submitting ? <Loader2 className="size-5 animate-spin" /> : <WhatsAppIcon className="size-5" />}
          {belowMin
            ? `Mínimo ${progress?.minQty} unidades`
            : blocked
              ? "Tienda cerrada"
              : wholesale
                ? "Enviar pedido mayorista por WhatsApp"
                : "Enviar pedido por WhatsApp"}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          Se abrirá WhatsApp con tu pedido listo para enviar. Precios confirmados al registrar el pedido.
        </p>
      </aside>
    </form>
  );
}
