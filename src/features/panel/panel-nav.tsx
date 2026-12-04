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
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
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
import styles from "./panel.module.css";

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
  const groups = ["Pedidos y ventas", "Productos e inventario", "Clientes y mayoreo", "Configuración"];
  const advanced = new Set(["purchases", "suppliers", "costs", "import"]);
  const link = (item: PanelNavItem) => {
    const Icon = ICONS[item.icon];
    const active = isActive(pathname, item.href);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onNavigate={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground",
            active && "bg-accent font-semibold text-foreground",
          )}
        >
          <Icon className="size-4 shrink-0" aria-hidden /> {item.label}
        </Link>
      </li>
    );
  };
  return (
    <div className="space-y-3">
      <ul>{items.filter((item) => !item.group).map(link)}</ul>
      {groups.map((group) => {
        const links = items.filter((item) => item.group === group);
        if (links.length === 0) return null;
        const secondary = links.filter((item) => advanced.has(item.icon));
        return (
          <div key={group}>
            <h2 className="px-3 pb-1 text-xs font-semibold text-muted-foreground">{group}</h2>
            <ul>{links.filter((item) => !advanced.has(item.icon)).map(link)}</ul>
            {secondary.length > 0 && (
              <details key={pathname} open={secondary.some((item) => isActive(pathname, item.href))}>
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-3 text-sm hover:bg-accent [&::-webkit-details-marker]:hidden">
                  <ChevronDown className="size-4" aria-hidden /> Operaciones de inventario
                </summary>
                <ul className="ml-3 border-l pl-1">{secondary.map(link)}</ul>
              </details>
            )}
          </div>
        );
      })}
    </div>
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
  const [collapsed, setCollapsed] = useState(false);
  const mobileItems = items.filter((i) => i.mobile).slice(0, 4);

  return (
    <>
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col gap-4 border-r bg-card p-3 lg:flex",
          collapsed ? "w-[4.25rem]" : "w-64",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          {!collapsed && (
            <Link href="/panel" className="min-w-0" aria-label="Inicio del panel">
              <Logo logoUrl={logoUrl} name={businessName} size={32} />
            </Link>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="size-11 shrink-0"
            onClick={() => setCollapsed(!collapsed)}
            aria-expanded={!collapsed}
            aria-controls="panel-desktop-nav"
            aria-label={collapsed ? "Expandir menú" : "Plegar menú"}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
        </div>
        <nav id="panel-desktop-nav" aria-label="Panel" hidden={collapsed} className="min-h-0 flex-1 overflow-y-auto">
          <NavLinks items={items} />
        </nav>
        {!collapsed && <Footer email={email} />}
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
        <SheetContent
          side="left"
          aria-describedby={undefined}
          className={cn(styles.shell, "flex w-72 flex-col gap-4 p-4")}
        >
          <SheetHeader className="p-0">
            <SheetTitle>Menú</SheetTitle>
          </SheetHeader>
          <nav aria-label="Panel (menú)" className="min-h-0 flex-1 overflow-y-auto">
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
