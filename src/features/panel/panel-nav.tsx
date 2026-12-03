"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Bell,
  Boxes,
  Building,
  CalendarClock,
  ClipboardList,
  ExternalLink,
  FileUp,
  Home,
  ChartLine,
  Contact,
  HandCoins,
  UserCheck,
  LogOut,
  Menu,
  Package,
  Palette,
  ReceiptText,
  ScanBarcode,
  Ship,
  Store,
  Tags,
  Users,
  Wallet,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { signOut } from "@/features/auth/actions";
import { cn } from "@/lib/utils";
import type { PanelNavItem } from "./nav";

const ICONS = {
  home: Home,
  orders: ClipboardList,
  pos: ScanBarcode,
  cash: Wallet,
  invoices: ReceiptText,
  customers: Contact,
  applications: UserCheck,
  receivables: HandCoins,
  products: Package,
  catalog: Tags,
  stock: Boxes,
  purchases: Ship,
  suppliers: Building,
  costs: ChartLine,
  import: FileUp,
  waitlist: Bell,
  store: Store,
  hours: CalendarClock,
  theme: Palette,
  users: Users,
} as const;

function isActive(pathname: string, href: string) {
  return href === "/panel" ? pathname === "/panel" : pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinks({ items, onNavigate }: { items: PanelNavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item, idx) => {
        const Icon = ICONS[item.icon];
        const active = isActive(pathname, item.href);
        const groupStart = item.group && item.group !== items[idx - 1]?.group;
        return (
          <li key={item.href}>
            {groupStart && (
              <p className="px-3 pt-3 pb-1 text-[0.7rem] font-medium tracking-wider text-muted-foreground/80 uppercase">
                {item.group}
              </p>
            )}
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                active && "bg-accent text-foreground",
              )}
            >
              <Icon className="size-4 shrink-0" /> {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Footer({ email }: { email: string | null }) {
  return (
    <div className="mt-auto flex flex-col gap-1 border-t pt-3">
      <Link
        href="/"
        className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <ExternalLink className="size-4" /> Ver tienda
      </Link>
      <form action={signOut}>
        <button
          type="submit"
          className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <LogOut className="size-4" /> Salir
        </button>
      </form>
      {email && <p className="truncate px-3 pt-1 text-xs text-muted-foreground">{email}</p>}
    </div>
  );
}

/** Menú lateral fijo (PC) y menú inferior + hoja lateral (celular/tablet). */
export function PanelNav({
  items,
  logoUrl,
  businessName,
  email,
}: {
  items: PanelNavItem[];
  logoUrl: string | null;
  businessName: string;
  email: string | null;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const mobileItems = items.filter((i) => i.mobile).slice(0, 4);

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col gap-6 border-r bg-card/60 p-4 lg:flex">
        <Link href="/panel" aria-label="Inicio del panel">
          <Logo logoUrl={logoUrl} name={businessName} size={36} />
        </Link>
        <nav aria-label="Panel" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          <NavLinks items={items} />
        </nav>
        <Footer email={email} />
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-3 backdrop-blur lg:hidden">
        <Link href="/panel" aria-label="Inicio del panel">
          <Logo logoUrl={logoUrl} name={businessName} size={30} />
        </Link>
        <Button variant="ghost" size="icon" className="size-11" onClick={() => setOpen(true)} aria-label="Abrir menú">
          <Menu className="size-5" />
        </Button>
      </header>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="flex w-72 flex-col gap-4 p-4">
          <SheetHeader className="p-0">
            <SheetTitle>Menú</SheetTitle>
          </SheetHeader>
          <nav aria-label="Panel (menú)">
            <NavLinks items={items} onNavigate={() => setOpen(false)} />
          </nav>
          <Footer email={email} />
        </SheetContent>
      </Sheet>

      <nav
        aria-label="Panel inferior"
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className="mx-auto flex h-16 max-w-lg">
          {mobileItems.map((item) => {
            const Icon = ICONS[item.icon];
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-full min-h-11 flex-col items-center justify-center gap-0.5 text-[0.68rem] text-muted-foreground",
                    active && "text-foreground",
                  )}
                >
                  <Icon className="size-5" /> {item.label}
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="flex h-full min-h-11 w-full flex-col items-center justify-center gap-0.5 text-[0.68rem] text-muted-foreground"
            >
              <Menu className="size-5" /> Más
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
