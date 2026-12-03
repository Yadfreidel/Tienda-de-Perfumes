"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Search, User } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CartButton } from "@/features/carrito/cart-sheet";
import { cn } from "@/lib/utils";
import { SearchBox } from "./search-box";

export type NavLink = { href: string; label: string };

export function StoreHeader({
  logoUrl,
  businessName,
  currencySymbol,
  links,
}: {
  logoUrl: string | null;
  businessName: string;
  currencySymbol: string;
  links: NavLink[];
}) {
  const pathname = usePathname();
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4">
        <Link href="/" className="shrink-0" aria-label={`${businessName}, inicio`}>
          <Logo logoUrl={logoUrl} name={businessName} size={40} />
        </Link>

        <nav aria-label="Principal" className="mx-4 hidden flex-1 items-center gap-1 lg:flex">
          {links.map((l) => {
            const active =
              l.href === "/" ? pathname === "/" : pathname.startsWith(l.href.split("?")[0]) && l.href !== "/";
            return (
              <Link
                key={l.href}
                href={l.href}
                className={cn(
                  "rounded-md px-3 py-2 text-sm tracking-wide text-muted-foreground transition-colors hover:text-foreground",
                  active && "text-foreground",
                )}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <SearchBox className="hidden w-72 md:block" currencySymbol={currencySymbol} />
          <Button
            variant="ghost"
            size="icon"
            className="size-11 md:hidden"
            onClick={() => setSearchOpen(true)}
            aria-label="Buscar"
          >
            <Search className="size-5" />
          </Button>
          <Button asChild variant="ghost" size="icon" className="hidden size-11 sm:inline-flex">
            <Link href="/cuenta" aria-label="Mi cuenta">
              <User className="size-5" />
            </Link>
          </Button>
          <CartButton />
        </div>
      </div>

      <Sheet open={searchOpen} onOpenChange={setSearchOpen}>
        <SheetContent side="top" className="p-4">
          <SheetHeader className="p-0">
            <SheetTitle>Buscar</SheetTitle>
          </SheetHeader>
          <SearchBox currencySymbol={currencySymbol} autoFocus onDone={() => setSearchOpen(false)} />
        </SheetContent>
      </Sheet>
    </header>
  );
}
