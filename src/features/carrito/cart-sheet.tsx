"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Check, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { formatMoney } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { CartLines } from "./cart-lines";
import { cartTotals } from "./cart-math";
import { useCart, useHydrated } from "./store";

function focusDestination() {
  const destination = document.querySelector<HTMLElement>("#contenido h1, #contenido:not(:has(h1))");
  if (!destination) return;
  destination.tabIndex = -1;
  destination.focus({ preventScroll: true });
}

/** Carrito: hoja desde abajo en celular, panel lateral en tablet y PC. */
export function CartSheet({ currencySymbol }: { currencySymbol: string }) {
  const open = useCart((s) => s.open);
  const setOpen = useCart((s) => s.setOpen);
  const items = useCart((s) => s.items);
  const confirmation = useCart((s) => s.confirmation);
  const pathname = usePathname();
  const opener = useRef<HTMLElement | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const destination = useRef<string | null>(null);
  const isMobile = !useMediaQuery("(min-width: 640px)", true);
  const totals = cartTotals(items);

  useEffect(() => {
    if (destination.current === pathname && !open) {
      const frame = requestAnimationFrame(() => {
        destination.current = null;
        focusDestination();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [pathname, open]);

  function closeForNavigation(href: string) {
    destination.current = href;
    opener.current = null;
    setOpen(false);
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={cn("flex flex-col gap-0 p-0", isMobile ? "max-h-[85dvh] rounded-t-2xl" : "w-full sm:max-w-md")}
        onOpenAutoFocus={(event) => {
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          destination.current = null;
          event.preventDefault();
          title.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          opener.current?.focus({ preventScroll: true });
        }}
      >
        <SheetHeader className="border-b p-4">
          <SheetTitle ref={title} tabIndex={-1} className="font-heading tracking-wider">
            Tu carrito
          </SheetTitle>
          <SheetDescription>
            {totals.count === 0 ? "Aún no has agregado productos." : `${totals.count} artículo(s)`}
          </SheetDescription>
          {confirmation && (
            <p role="status" className="mt-2 flex items-start gap-2 rounded-lg bg-primary/10 px-3 py-2 text-sm">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>
                <strong>Agregado al carrito</strong>
                <br />
                {confirmation}
              </span>
            </p>
          )}
        </SheetHeader>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <ShoppingBag className="size-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Explora el catálogo y elige tu fragancia.</p>
            <Button asChild>
              <Link href="/catalogo" onNavigate={() => closeForNavigation("/catalogo")}>
                Ver catálogo
              </Link>
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Seguir comprando
            </Button>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-4">
              <CartLines currencySymbol={currencySymbol} onNavigate={closeForNavigation} />
            </div>
            <SheetFooter className="gap-3 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="flex items-center justify-between text-base">
                <span>Subtotal</span>
                <span className="font-semibold tabular-nums" data-testid="cart-subtotal">
                  {formatMoney(totals.subtotal, currencySymbol)}
                </span>
              </div>
              <Button asChild size="lg" className="min-h-12 w-full text-base">
                <Link href="/carrito" onNavigate={() => closeForNavigation("/carrito")}>
                  Finalizar pedido
                </Link>
              </Button>
              <Button variant="ghost" className="min-h-11 w-full" onClick={() => setOpen(false)}>
                Seguir comprando
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function CartButton({ className }: { className?: string }) {
  const count = useCart((s) => s.items.reduce((n, i) => n + i.quantity, 0));
  const setOpen = useCart((s) => s.setOpen);
  const hydrated = useHydrated();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn("relative size-11", className)}
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        setOpen(true);
      }}
      aria-label={hydrated && count > 0 ? `Carrito, ${count} artículos` : "Carrito"}
      data-testid="cart-button"
    >
      <ShoppingBag className="size-5" />
      {hydrated && count > 0 && (
        <span className="absolute top-1 right-1 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[0.65rem] font-bold text-primary-foreground tabular-nums">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Button>
  );
}
