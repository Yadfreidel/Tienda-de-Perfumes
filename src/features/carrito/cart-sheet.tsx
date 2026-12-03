"use client";

import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { formatMoney } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { CartLines } from "./cart-lines";
import { cartTotals } from "./cart-math";
import { useCart, useHydrated } from "./store";

/** Carrito: hoja desde abajo en celular, panel lateral en tablet y PC. */
export function CartSheet({ currencySymbol }: { currencySymbol: string }) {
  const open = useCart((s) => s.open);
  const setOpen = useCart((s) => s.setOpen);
  const items = useCart((s) => s.items);
  const isMobile = !useMediaQuery("(min-width: 640px)", true);
  const totals = cartTotals(items);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={cn("flex flex-col gap-0 p-0", isMobile ? "max-h-[85dvh] rounded-t-2xl" : "w-full sm:max-w-md")}
      >
        <SheetHeader className="border-b p-4">
          <SheetTitle className="font-heading tracking-wider">Tu carrito</SheetTitle>
          <SheetDescription>
            {totals.count === 0 ? "Aún no has agregado productos." : `${totals.count} artículo(s)`}
          </SheetDescription>
        </SheetHeader>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
            <ShoppingBag className="size-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Explora el catálogo y elige tu fragancia.</p>
            <Button asChild onClick={() => setOpen(false)}>
              <Link href="/catalogo">Ver catálogo</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-4">
              <CartLines currencySymbol={currencySymbol} onNavigate={() => setOpen(false)} />
            </div>
            <SheetFooter className="gap-3 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="flex items-center justify-between text-base">
                <span>Subtotal</span>
                <span className="font-semibold tabular-nums" data-testid="cart-subtotal">
                  {formatMoney(totals.subtotal, currencySymbol)}
                </span>
              </div>
              <Button asChild size="lg" className="min-h-12 w-full text-base" onClick={() => setOpen(false)}>
                <Link href="/carrito">Finalizar pedido</Link>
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
      onClick={() => setOpen(true)}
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
