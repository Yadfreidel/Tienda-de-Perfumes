"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Printer, ReceiptText, Share2, Wallet } from "lucide-react";
import { toast } from "sonner";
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
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useHydrated } from "@/features/carrito/store";
import { usePanel } from "@/features/panel/panel-providers";
import { can } from "@/lib/permissions/access";
import { formatTime12 } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { openCashSession, type InvoiceCreated } from "./actions";
import { PaymentDialog } from "./payment-dialog";
import { ProductSearch, type ProductSearchHandle } from "./product-search";
import { fetchOrderForPos, fetchSessionReport, posSearch, type PosProduct } from "./queries";
import { shareInvoicePdf } from "./share";
import { lineFromProduct, useTicket } from "./store";
import { ticketTotals } from "./ticket-math";
import { TicketPanel } from "./ticket-panel";

export type PosSettings = { taxRate: number; pricesIncludeTax: boolean };

export function PosScreen({ settings, orderId }: { settings: PosSettings; orderId: string | null }) {
  const { access, currencySymbol } = usePanel();
  const hydrated = useHydrated();
  const {
    data: session,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["pos-session"],
    queryFn: () => fetchSessionReport(),
  });

  if (isLoading || !hydrated) return <Skeleton className="h-[70dvh] rounded-xl" />;
  if (error) return <p className="text-destructive">{(error as Error).message}</p>;
  if (!session) return <OpenSession currencySymbol={currencySymbol} />;
  return (
    <Register
      settings={settings}
      orderId={orderId}
      currencySymbol={currencySymbol}
      canDiscount={can(access, "dar_descuentos")}
      sessionLabel={`${session.code} · abierta ${formatTime12(new Date(session.opened_at))}`}
    />
  );
}

function OpenSession({ currencySymbol }: { currencySymbol: string }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="mx-auto flex max-w-sm flex-col gap-4 rounded-xl border bg-card p-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await openCashSession({ opening_amount: Number(amount.replace(",", ".") || 0), notes });
          if (!r.ok) {
            toast.error(r.error);
            return;
          }
          toast.success("Caja abierta");
          await queryClient.invalidateQueries({ queryKey: ["pos-session"] });
        });
      }}
    >
      <div className="flex items-center gap-3">
        <Wallet className="size-6 text-muted-foreground" />
        <div>
          <h2 className="font-heading text-lg">Abrir caja</h2>
          <p className="text-sm text-muted-foreground">Cuenta el efectivo con que empiezas el turno.</p>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="open-amount">Fondo de caja ({currencySymbol})</Label>
        <Input
          id="open-amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          className="h-12 text-lg tabular-nums"
          placeholder="0"
          autoFocus
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="open-notes">Nota (opcional)</Label>
        <Input id="open-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="h-11" />
      </div>
      <Button type="submit" size="lg" className="min-h-12" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" />} Abrir caja
      </Button>
    </form>
  );
}

function Register({
  settings,
  orderId,
  currencySymbol,
  canDiscount,
  sessionLabel,
}: {
  settings: PosSettings;
  orderId: string | null;
  currencySymbol: string;
  canDiscount: boolean;
  sessionLabel: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const ticket = useTicket();
  const searchRef = useRef<ProductSearchHandle>(null);
  const [paying, setPaying] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [done, setDone] = useState<{ result: InvoiceCreated; phone: string | null } | null>(null);
  const loadedOrder = useRef<string | null>(null);

  const totals = ticketTotals(ticket.lines, {
    priceList: ticket.priceList,
    invoiceDiscount: ticket.invoiceDiscount,
    shippingCost: ticket.shippingCost,
    taxRate: settings.taxRate,
    pricesIncludeTax: settings.pricesIncludeTax,
  });
  const itemCount = ticket.lines.reduce((n, l) => n + (l.sale_unit === "unit" ? l.quantity : 1), 0);

  // Pedido web → ticket (?pedido=<id>).
  useEffect(() => {
    if (!orderId || loadedOrder.current === orderId) return;
    loadedOrder.current = orderId;
    void (async () => {
      try {
        const order = await fetchOrderForPos(orderId);
        if (!order) throw new Error("Pedido no encontrado");
        if (order.invoice_id) throw new Error(`El pedido ${order.number} ya fue facturado`);
        if (order.status === "cancelled") throw new Error(`El pedido ${order.number} está cancelado`);
        const ids = order.order_items.map((i) => i.variant_id);
        const { data: variants, error } = await getBrowserSupabase()
          .from("product_variants")
          .select("id, sku")
          .in("id", ids);
        if (error) throw error;
        const products = await Promise.all(
          (variants ?? []).map(async (v) => (await posSearch(v.sku, 5)).find((p) => p.variant_id === v.id) ?? null),
        );
        const byId = new Map(products.filter((p): p is PosProduct => p !== null).map((p) => [p.variant_id, p]));
        const lines = order.order_items.flatMap((i) => {
          const p = byId.get(i.variant_id);
          return p ? [lineFromProduct(p, "unit", i.quantity)] : [];
        });
        if (lines.length < order.order_items.length) {
          toast.warning("Algunos productos del pedido ya no están activos");
        }
        ticket.loadOrder(
          { id: order.id, number: order.number },
          lines,
          { id: order.customer_id, name: order.customer_name, phone: order.customer_phone, rnc: "", wholesale: false },
          Number(order.shipping_cost),
        );
        toast.success(`Pedido ${order.number} cargado en el ticket`);
      } catch (e) {
        toast.error((e as Error).message);
      } finally {
        router.replace("/pos");
      }
    })();
  }, [orderId, router, ticket]);

  // Atajos de teclado: F2 buscar, F9 cobrar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "F9") {
        e.preventDefault();
        if (useTicket.getState().lines.length > 0) setPaying(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onAdd = (p: PosProduct, unit: "unit" | "ml") => {
    ticket.add(p, unit);
    toast.success(`${p.product_name} agregado`, { duration: 1200 });
  };

  const panelProps = {
    totals,
    currencySymbol,
    canDiscount,
    taxRate: settings.taxRate,
    pricesIncludeTax: settings.pricesIncludeTax,
    onCharge: () => {
      setSheetOpen(false);
      setPaying(true);
    },
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-muted px-3 py-1">Caja {sessionLabel}</span>
        <Button asChild variant="ghost" className="min-h-11 gap-2">
          <Link href="/pos/caja">
            <Wallet className="size-4" /> Caja
          </Link>
        </Button>
        <Button asChild variant="ghost" className="min-h-11 gap-2">
          <Link href="/pos/facturas">
            <ReceiptText className="size-4" /> Facturas
          </Link>
        </Button>
        <span className="ml-auto hidden text-xs text-muted-foreground lg:inline">F2 buscar · F9 cobrar</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <ProductSearch ref={searchRef} currencySymbol={currencySymbol} onAdd={onAdd} />
        <TicketPanel {...panelProps} className="sticky top-4 hidden max-h-[calc(100dvh-2rem)] self-start lg:flex" />
      </div>

      {/* Celular y tablet: barra fija con el total que abre el ticket. */}
      <div className="fixed inset-x-0 bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom))] z-30 border-t bg-background/95 p-3 backdrop-blur lg:hidden">
        <Button className="min-h-12 w-full justify-between text-base" onClick={() => setSheetOpen(true)}>
          <span>
            Ticket · {itemCount} {itemCount === 1 ? "artículo" : "artículos"}
          </span>
          <span className="tabular-nums">{formatMoney(totals.total, currencySymbol)}</span>
        </Button>
      </div>
      <div className="h-20 lg:hidden" aria-hidden />
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="bottom" className="flex h-[90dvh] flex-col gap-0 p-0">
          <SheetHeader className="border-b p-3">
            <SheetTitle>Ticket</SheetTitle>
          </SheetHeader>
          <TicketPanel {...panelProps} className="min-h-0 flex-1 rounded-none border-0" />
        </SheetContent>
      </Sheet>

      {paying && (
        <PaymentDialog
          total={totals.total}
          currencySymbol={currencySymbol}
          onClose={() => setPaying(false)}
          onDone={(result, phone) => {
            setPaying(false);
            setDone({ result, phone });
            void queryClient.invalidateQueries({ queryKey: ["pos-session"] });
            void queryClient.invalidateQueries({ queryKey: ["pos-search"] });
            void queryClient.invalidateQueries({ queryKey: ["orders"] });
          }}
        />
      )}
      {done && (
        <SaleDone
          result={done.result}
          phone={done.phone}
          currencySymbol={currencySymbol}
          onClose={() => {
            setDone(null);
            searchRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}

function SaleDone({
  result,
  phone,
  currencySymbol,
  onClose,
}: {
  result: InvoiceCreated;
  phone: string | null;
  currencySymbol: string;
  onClose: () => void;
}) {
  const money = (v: number) => formatMoney(v, currencySymbol);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader className="items-center text-center">
          <CheckCircle2 className="size-10 text-primary" />
          <DialogTitle>Factura {result.code}</DialogTitle>
          <DialogDescription>Total {money(result.total)}</DialogDescription>
        </DialogHeader>
        {result.change > 0 && (
          <p className="rounded-lg bg-muted p-4 text-center">
            <span className="block text-sm text-muted-foreground">Vuelto</span>
            <span className="text-3xl font-semibold tabular-nums">{money(result.change)}</span>
          </p>
        )}
        {result.balance > 0 && (
          <p className="text-center text-sm">
            Queda a crédito: <span className="font-semibold tabular-nums">{money(result.balance)}</span>
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button asChild variant="outline" className="min-h-12 gap-2">
            <a href={`/ticket/${result.id}?print=1`} target="_blank" rel="noopener">
              <Printer className="size-4" /> Imprimir
            </a>
          </Button>
          <Button
            variant="outline"
            className="min-h-12 gap-2"
            onClick={() => void shareInvoicePdf(result.id, result.code, phone)}
          >
            <Share2 className="size-4" /> PDF / WhatsApp
          </Button>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button asChild variant="ghost" className="min-h-11">
            <Link href={`/pos/facturas/${result.id}`}>Ver factura</Link>
          </Button>
          <Button className="min-h-11" onClick={onClose} autoFocus>
            Nueva venta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
