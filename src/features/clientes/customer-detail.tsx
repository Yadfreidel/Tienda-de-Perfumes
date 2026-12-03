"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { HandCoins, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { addCustomerPayment, setCustomerWholesale, updateCustomer } from "@/features/mayoreo/actions";
import { usePanel } from "@/features/panel/panel-providers";
import { InvoiceStatusBadge } from "@/features/pos/invoice-status";
import { MethodSelect } from "@/features/pos/invoice-detail";
import type { PaymentMethod } from "@/features/pos/ticket-math";
import { buildWhatsAppUrl } from "@/features/whatsapp/order-message";
import { can } from "@/lib/permissions/access";
import { formatDateTime } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { formatPhone } from "@/lib/format/phone";
import { fetchCustomer, type CustomerDetail as Detail } from "./queries";
import { reminderMessage } from "./messages";

const num = (v: string) => {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const dmy = (d: string) => d.split("-").reverse().join("/");

export function CustomerDetail({ id, businessName }: { id: string; businessName: string }) {
  const { access, currencySymbol } = usePanel();
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["customer", id], queryFn: () => fetchCustomer(id) });
  const [abono, setAbono] = useState(false);
  const money = (v: number | string | null | undefined) => formatMoney(v ?? 0, currencySymbol);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["customer", id] });
    void queryClient.invalidateQueries({ queryKey: ["customers"] });
    void queryClient.invalidateQueries({ queryKey: ["receivables"] });
  };

  if (isLoading) return <Skeleton className="h-96 rounded-xl" />;
  if (error) return <p className="text-destructive">{(error as Error).message}</p>;
  if (!data?.customer) return <p className="text-muted-foreground">No se encontró el cliente.</p>;
  const c = data.customer;
  const rec = data.receivable;
  const manage = can(access, "gestionar_clientes");
  const today = new Date().toISOString().slice(0, 10);
  const available = c.credit_limit === null ? null : Math.max(Number(c.credit_limit) - (rec?.balance ?? 0), 0);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
      <div className="flex flex-col gap-4">
        <section className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Resumen de crédito">
          <Tile label="Saldo" value={money(rec?.balance ?? 0)} />
          <Tile label="Vencido" value={money(rec?.overdue ?? 0)} tone={rec && rec.overdue > 0 ? "bad" : undefined} />
          <Tile
            label="Límite"
            value={
              c.credit_limit === null
                ? "Sin tope"
                : Number(c.credit_limit) === 0
                  ? "Sin crédito"
                  : money(c.credit_limit)
            }
          />
          <Tile label="Disponible" value={available === null ? "Sin tope" : money(available)} />
        </section>

        <div className="flex flex-wrap gap-2">
          {can(access, "usar_pos") && (rec?.balance ?? 0) > 0 && (
            <Button className="min-h-11 gap-2" onClick={() => setAbono(true)}>
              <HandCoins className="size-4" /> Registrar abono
            </Button>
          )}
          {(rec?.balance ?? 0) > 0 && c.phone && (
            <Button asChild variant="outline" className="min-h-11 gap-2">
              <a
                href={buildWhatsAppUrl(
                  c.phone,
                  reminderMessage({
                    name: c.full_name,
                    businessName,
                    balance: money(rec!.balance),
                    overdue: rec!.overdue > 0 ? money(rec!.overdue) : null,
                    invoices: data.openInvoices.map((i) => ({
                      code: i.code,
                      balance: money(i.balance),
                      due: i.due_date ? dmy(i.due_date) : null,
                    })),
                  }),
                )}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle className="size-4" /> Recordatorio por WhatsApp
              </a>
            </Button>
          )}
        </div>

        <section aria-labelledby="abiertas">
          <h2 id="abiertas" className="mb-2 font-medium">
            Facturas con saldo
          </h2>
          {data.openInvoices.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              No tiene facturas pendientes.
            </p>
          ) : (
            <ul className="grid gap-2">
              {data.openInvoices.map((i) => {
                const late = i.due_date !== null && i.due_date < today;
                return (
                  <li key={i.id}>
                    <Link
                      href={`/pos/facturas/${i.id}`}
                      className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-card p-3 text-sm hover:bg-accent"
                    >
                      <span className="font-medium">{i.code}</span>
                      <span className="text-muted-foreground">{formatDateTime(i.created_at)}</span>
                      {i.due_date && (
                        <span className={late ? "font-medium text-destructive" : "text-muted-foreground"}>
                          {late ? "Vencida" : "Vence"} {dmy(i.due_date)}
                        </span>
                      )}
                      <span className="ml-auto text-right tabular-nums">
                        <span className="font-semibold">{money(i.balance)}</span>
                        <span className="block text-xs text-muted-foreground">de {money(i.total)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="recientes">
          <h2 id="recientes" className="mb-2 font-medium">
            Últimas facturas
          </h2>
          <ul className="grid gap-2">
            {data.recentInvoices.map((i) => (
              <li key={i.id}>
                <Link
                  href={`/pos/facturas/${i.id}`}
                  className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-card p-3 text-sm hover:bg-accent"
                >
                  <span className="font-medium">{i.code}</span>
                  <InvoiceStatusBadge invoice={i} />
                  <span className="text-muted-foreground">{formatDateTime(i.created_at)}</span>
                  <span className="ml-auto font-semibold tabular-nums">{money(i.total)}</span>
                </Link>
              </li>
            ))}
            {data.recentInvoices.length === 0 && (
              <li className="text-sm text-muted-foreground">Aún no tiene facturas.</li>
            )}
          </ul>
        </section>
      </div>

      <aside className="flex flex-col gap-4">
        <section className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4">
          <div>
            <p className="font-medium">Cliente mayorista</p>
            <p className="text-xs text-muted-foreground">
              {c.user_id ? "Ve precios por volumen en la tienda." : "Precio mayorista en el punto de venta."}
            </p>
          </div>
          <WholesaleSwitch id={c.id} value={c.customer_type === "wholesale"} disabled={!manage} onDone={refresh} />
        </section>
        <CustomerForm key={c.updated_at} customer={c} manage={manage} onDone={refresh} />
      </aside>

      {abono && rec && (
        <AbonoDialog
          customerId={c.id}
          name={c.business_name || c.full_name}
          balance={rec.balance}
          currencySymbol={currencySymbol}
          onClose={() => setAbono(false)}
          onDone={refresh}
        />
      )}
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: "bad" }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`font-semibold tabular-nums ${tone === "bad" ? "text-destructive" : ""}`}>{value}</p>
    </div>
  );
}

function WholesaleSwitch({
  id,
  value,
  disabled,
  onDone,
}: {
  id: string;
  value: boolean;
  disabled: boolean;
  onDone: () => void;
}) {
  const [pending, start] = useTransition();
  return (
    <Switch
      checked={value}
      disabled={disabled || pending}
      aria-label="Cliente mayorista"
      onCheckedChange={(v) =>
        start(async () => {
          const r = await setCustomerWholesale(id, v);
          if (!r.ok) return void toast.error(r.error);
          toast.success(v ? "Ahora es cliente mayorista" : "Volvió a precio de detalle");
          onDone();
        })
      }
    />
  );
}

function CustomerForm({
  customer: c,
  manage,
  onDone,
}: {
  customer: NonNullable<Detail["customer"]>;
  manage: boolean;
  onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const [noLimit, setNoLimit] = useState(c.credit_limit === null);
  return (
    <form
      className="grid gap-3 rounded-xl border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const get = (k: string) => String(f.get(k) ?? "");
        start(async () => {
          const r = await updateCustomer({
            id: c.id,
            full_name: get("full_name"),
            business_name: get("business_name"),
            phone: get("phone"),
            email: get("email"),
            rnc: get("rnc"),
            address: get("address"),
            notes: get("notes"),
            credit_limit: noLimit ? null : num(get("credit_limit")),
            credit_days: Math.round(num(get("credit_days"))),
          });
          if (!r.ok) return void toast.error(r.error);
          toast.success("Cliente guardado");
          onDone();
        });
      }}
    >
      <h2 className="font-medium">Datos del cliente</h2>
      <Field name="full_name" label="Nombre" defaultValue={c.full_name} required />
      <Field name="business_name" label="Negocio" defaultValue={c.business_name ?? ""} />
      <Field name="phone" label="Teléfono" defaultValue={formatPhone(c.phone)} inputMode="tel" />
      <Field name="email" label="Correo" defaultValue={c.email ?? ""} type="email" />
      <Field name="rnc" label="RNC o cédula" defaultValue={c.rnc ?? ""} />
      <Field name="address" label="Dirección" defaultValue={c.address ?? ""} />
      <div className="grid gap-1.5">
        <Label htmlFor="notes">Notas</Label>
        <Textarea id="notes" name="notes" defaultValue={c.notes ?? ""} rows={2} />
      </div>
      <fieldset className="grid gap-3 rounded-lg border p-3" disabled={!manage}>
        <legend className="px-1 text-sm font-medium">Crédito</legend>
        {!manage && <p className="text-xs text-muted-foreground">Solo un administrador puede cambiar el crédito.</p>}
        <label className="flex items-center justify-between gap-2 text-sm">
          Sin tope de crédito
          <Switch checked={noLimit} onCheckedChange={setNoLimit} disabled={!manage} />
        </label>
        {!noLimit && (
          <Field
            name="credit_limit"
            label="Límite (0 = sin crédito)"
            defaultValue={String(Number(c.credit_limit ?? 0))}
            inputMode="decimal"
          />
        )}
        <Field name="credit_days" label="Días para pagar" defaultValue={String(c.credit_days)} inputMode="numeric" />
      </fieldset>
      <Button type="submit" disabled={pending} className="min-h-11">
        {pending && <Loader2 className="size-4 animate-spin" />} Guardar
      </Button>
      {c.customer_type === "wholesale" && <Badge className="w-fit">Mayorista</Badge>}
    </form>
  );
}

function Field({ name, label, ...rest }: { name: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} className="h-11" {...rest} />
    </div>
  );
}

function AbonoDialog({
  customerId,
  name,
  balance,
  currencySymbol,
  onClose,
  onDone,
}: {
  customerId: string;
  name: string;
  balance: number;
  currencySymbol: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [amount, setAmount] = useState(String(balance));
  const [reference, setReference] = useState("");
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Abono de {name}</DialogTitle>
          <DialogDescription>
            Saldo {formatMoney(balance, currencySymbol)}. Se aplica primero a la factura que vence antes.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <MethodSelect value={method} onChange={setMethod} />
          <div className="grid gap-1.5">
            <Label htmlFor="cliente-abono">Monto</Label>
            <Input
              id="cliente-abono"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              className="h-11 tabular-nums"
            />
          </div>
          {method !== "cash" && (
            <Input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Referencia (opcional)"
              className="h-11"
              aria-label="Referencia"
            />
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" className="min-h-11" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            className="min-h-11"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await addCustomerPayment({ customer_id: customerId, method, amount: num(amount), reference });
                if (!r.ok) return void toast.error(r.error);
                const codes = r.data.applied.map((a) => a.code).join(", ");
                toast.success(
                  `Abono aplicado a ${codes}. ${r.data.balance > 0 ? `Queda ${formatMoney(r.data.balance, currencySymbol)}` : "Cuenta saldada"}`,
                );
                onDone();
                onClose();
              })
            }
          >
            {pending && <Loader2 className="size-4 animate-spin" />} Registrar abono
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
