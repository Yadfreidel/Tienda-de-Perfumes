"use client";

import { useState } from "react";
import { Minus, Percent, Plus, Trash2, UserRound, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMoney } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { CustomerCreditLine } from "./customer-credit";
import { CustomerDialog } from "./customer-dialog";
import { useTicket } from "./store";
import type { TicketTotals } from "./ticket-math";

/** Número desde un campo de texto (acepta coma decimal). */
const num = (v: string) => {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

export function TicketPanel({
  totals,
  currencySymbol,
  canDiscount,
  taxRate,
  pricesIncludeTax,
  onCharge,
  className,
}: {
  totals: TicketTotals;
  currencySymbol: string;
  canDiscount: boolean;
  taxRate: number;
  pricesIncludeTax: boolean;
  onCharge: () => void;
  className?: string;
}) {
  const t = useTicket();
  const [customerOpen, setCustomerOpen] = useState(false);
  const [discountFor, setDiscountFor] = useState<string | null>(null);
  const [showInvoiceDiscount, setShowInvoiceDiscount] = useState(t.invoiceDiscount > 0);
  const money = (v: number) => formatMoney(v, currencySymbol);

  return (
    <section className={cn("flex min-h-0 flex-col rounded-xl border bg-card", className)} aria-label="Ticket">
      <div className="flex flex-col gap-2 border-b p-3">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="min-h-11 min-w-0 flex-1 justify-start gap-2"
            onClick={() => setCustomerOpen(true)}
          >
            <UserRound className="size-4 shrink-0" />
            <span className="truncate">{t.customer?.name ?? "Consumidor final"}</span>
            {t.customer?.wholesale && <Badge variant="secondary">Mayorista</Badge>}
          </Button>
          {t.customer && (
            <Button
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label="Quitar cliente"
              onClick={() => t.setCustomer(null)}
            >
              <X className="size-4" />
            </Button>
          )}
        </div>
        {t.customer?.id && <CustomerCreditLine customerId={t.customer.id} currencySymbol={currencySymbol} />}
        {t.customer?.wholesale && (
          <div
            className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
            role="radiogroup"
            aria-label="Lista de precios"
          >
            {(["retail", "wholesale"] as const).map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={t.priceList === l}
                onClick={() => t.setPriceList(l)}
                className={cn(
                  "min-h-10 rounded-md text-sm",
                  t.priceList === l ? "bg-background font-medium shadow-sm" : "text-muted-foreground",
                )}
              >
                {l === "retail" ? "Detalle" : "Mayorista"}
              </button>
            ))}
          </div>
        )}
        {t.order && (
          <p className="flex items-center justify-between rounded-md bg-muted px-3 py-2 text-sm">
            <span>
              Pedido <span className="font-medium">{t.order.number}</span>
            </span>
            <button type="button" className="text-xs underline" onClick={() => t.clear()}>
              Descartar
            </button>
          </p>
        )}
      </div>

      <ul className="min-h-24 flex-1 divide-y overflow-y-auto">
        {t.lines.length === 0 && (
          <li className="p-8 text-center text-sm text-muted-foreground">
            Agrega productos con la búsqueda o el lector de códigos.
          </li>
        )}
        {t.lines.map((l) => {
          const lt = totals.lines.get(l.key);
          const tierApplied = lt && l.sale_unit === "unit" && lt.unitPrice !== l.retail_price;
          const over = l.sale_unit === "unit" ? l.quantity > l.available : false;
          return (
            <li key={l.key} className="flex flex-col gap-2 p-3">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.product_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {l.sale_unit === "ml" ? `ml sueltos de ${l.size_ml} ml` : l.variant_label} ·{" "}
                    {lt && (
                      <>
                        {tierApplied && <s className="mr-1">{money(l.retail_price)}</s>}
                        {money(lt.unitPrice)}
                        {l.sale_unit === "ml" ? "/ml" : ""}
                      </>
                    )}
                  </p>
                  {over && <p className="text-xs text-destructive">Solo hay {l.available} disponibles</p>}
                </div>
                <p className="shrink-0 text-sm font-semibold tabular-nums">{lt ? money(lt.total) : ""}</p>
              </div>
              <div className="flex items-center gap-1">
                {l.sale_unit === "unit" ? (
                  <div className="flex items-center rounded-lg border">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11"
                      aria-label="Restar uno"
                      onClick={() => t.setQuantity(l.key, l.quantity - 1)}
                    >
                      <Minus className="size-4" />
                    </Button>
                    <Input
                      value={String(l.quantity)}
                      onChange={(e) => t.setQuantity(l.key, Math.max(1, Math.round(num(e.target.value))))}
                      inputMode="numeric"
                      className="h-11 w-12 border-0 text-center tabular-nums shadow-none"
                      aria-label="Cantidad"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11"
                      aria-label="Sumar uno"
                      onClick={() => t.setQuantity(l.key, l.quantity + 1)}
                    >
                      <Plus className="size-4" />
                    </Button>
                  </div>
                ) : (
                  <label className="flex items-center gap-2 text-sm">
                    <Input
                      value={String(l.quantity)}
                      onChange={(e) => t.setQuantity(l.key, Math.min(num(e.target.value), l.size_ml * 50))}
                      inputMode="decimal"
                      className="h-11 w-20 text-center tabular-nums"
                      aria-label="Mililitros"
                    />
                    ml
                  </label>
                )}
                {canDiscount && (
                  <Button
                    variant={l.discount > 0 ? "secondary" : "ghost"}
                    size="icon"
                    className="size-11"
                    aria-label="Descuento de la línea"
                    onClick={() => setDiscountFor(discountFor === l.key ? null : l.key)}
                  >
                    <Percent className="size-4" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto size-11"
                  aria-label={`Quitar ${l.product_name}`}
                  onClick={() => t.remove(l.key)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
              {discountFor === l.key && (
                <label className="flex items-center gap-2 text-sm">
                  Descuento ({currencySymbol})
                  <Input
                    value={l.discount ? String(l.discount) : ""}
                    onChange={(e) => t.setDiscount(l.key, num(e.target.value))}
                    inputMode="decimal"
                    className="h-11 w-28 tabular-nums"
                    autoFocus
                  />
                </label>
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-2 border-t p-3 text-sm">
        {canDiscount && (
          <div>
            {!showInvoiceDiscount ? (
              <button type="button" className="text-xs underline" onClick={() => setShowInvoiceDiscount(true)}>
                Descuento a toda la factura
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="grid gap-1">
                  <Label htmlFor="inv-disc" className="text-xs">
                    Descuento general ({currencySymbol})
                  </Label>
                  <Input
                    id="inv-disc"
                    value={t.invoiceDiscount ? String(t.invoiceDiscount) : ""}
                    onChange={(e) => t.setInvoiceDiscount(num(e.target.value))}
                    inputMode="decimal"
                    className="h-11 tabular-nums"
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="inv-disc-reason" className="text-xs">
                    Motivo
                  </Label>
                  <Input
                    id="inv-disc-reason"
                    value={t.discountReason}
                    onChange={(e) => t.setInvoiceDiscount(t.invoiceDiscount, e.target.value)}
                    className="h-11"
                    maxLength={200}
                  />
                </div>
              </div>
            )}
          </div>
        )}
        <dl className="grid gap-1">
          {totals.lineDiscount + totals.invoiceDiscount > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <dt>Descuentos</dt>
              <dd className="tabular-nums">-{money(totals.lineDiscount + totals.invoiceDiscount)}</dd>
            </div>
          )}
          {(totals.shipping > 0 || t.order) && (
            <div className="flex items-center justify-between gap-2 text-muted-foreground">
              <dt>Envío</dt>
              <dd>
                <Input
                  value={t.shippingCost ? String(t.shippingCost) : ""}
                  onChange={(e) => t.setShipping(num(e.target.value))}
                  inputMode="decimal"
                  className="h-9 w-24 text-right tabular-nums"
                  aria-label="Costo de envío"
                  placeholder="0"
                />
              </dd>
            </div>
          )}
          <div className="flex justify-between text-muted-foreground">
            <dt>
              ITBIS {taxRate}%{pricesIncludeTax ? " incluido" : ""}
            </dt>
            <dd className="tabular-nums">{money(totals.tax)}</dd>
          </div>
          <div className="flex items-baseline justify-between text-lg font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{money(totals.total)}</dd>
          </div>
        </dl>
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <Button
            variant="outline"
            className="min-h-12"
            disabled={t.lines.length === 0 && !t.customer && !t.order}
            onClick={() => {
              if (t.lines.length === 0 || window.confirm("¿Vaciar el ticket?")) t.clear();
            }}
          >
            Vaciar
          </Button>
          <Button className="min-h-12 text-base" disabled={t.lines.length === 0} onClick={onCharge}>
            Cobrar {money(totals.total)} <kbd className="ml-1 hidden text-xs opacity-70 lg:inline">F9</kbd>
          </Button>
        </div>
      </div>

      {customerOpen && (
        <CustomerDialog
          open
          initial={t.customer}
          onClose={() => setCustomerOpen(false)}
          onPick={(c) => t.setCustomer(c)}
        />
      )}
    </section>
  );
}
