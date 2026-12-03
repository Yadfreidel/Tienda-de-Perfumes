"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LayoutGrid, MapPin, ShoppingBag, User } from "lucide-react";
import { useCart, useHydrated } from "@/features/carrito/store";
import { cn } from "@/lib/utils";

/** Menú inferior para celular y tablet. */
export function BottomNav() {
  const pathname = usePathname();
  const count = useCart((s) => s.items.reduce((n, i) => n + i.quantity, 0));
  const setOpen = useCart((s) => s.setOpen);
  const hydrated = useHydrated();

  const item = (active: boolean) =>
    cn(
      "flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 text-[0.68rem] text-muted-foreground",
      active && "text-foreground",
    );

  return (
    <nav
      aria-label="Menú inferior"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <div className="mx-auto flex h-16 max-w-lg items-stretch">
        <Link href="/" className={item(pathname === "/")}>
          <Home className="size-5" /> Inicio
        </Link>
        <Link href="/catalogo" className={item(pathname.startsWith("/catalogo") || pathname.startsWith("/producto"))}>
          <LayoutGrid className="size-5" /> Catálogo
        </Link>
        <button type="button" onClick={() => setOpen(true)} className={item(pathname === "/carrito")}>
          <span className="relative">
            <ShoppingBag className="size-5" />
            {hydrated && count > 0 && (
              <span className="absolute -top-1.5 -right-2.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.6rem] font-bold text-primary-foreground">
                {count > 99 ? "99+" : count}
              </span>
            )}
          </span>
          Carrito
        </button>
        <Link href="/contacto" className={item(pathname === "/contacto")}>
          <MapPin className="size-5" /> Contacto
        </Link>
        <Link href="/cuenta" className={item(pathname.startsWith("/cuenta"))}>
          <User className="size-5" /> Cuenta
        </Link>
      </div>
    </nav>
  );
}
