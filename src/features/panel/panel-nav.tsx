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
  X,
  PanelLeftClose,
  PanelLeftOpen,
  HandCoins,
  UserCheck,
  LogOut,
  Menu,
  Megaphone,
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
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { signOut } from "@/features/auth/actions";
import { cn } from "@/lib/utils";
import { PANEL_NAV_GROUPS, type PanelNavItem } from "./nav";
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
  announcements: Megaphone,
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

function NavLinks({
  items,
  pathname,
  onNavigate,
}: {
  items: PanelNavItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  // Las rutas específicas prevalecen sobre sus rutas padre.
  const activeHref = items.reduce((active, { href }) => {
    const matches = pathname === href || (href !== "/panel" && pathname.startsWith(href + "/"));
    return matches && href.length > active.length ? href : active;
  }, "");

  const link = (item: PanelNavItem) => {
    const Icon = ICONS[item.icon];
    const active = item.href === activeHref;
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onNavigate={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex min-h-11 items-center gap-3 rounded-lg border border-transparent px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground",
            active && "border-border bg-accent font-semibold text-foreground",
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
      {PANEL_NAV_GROUPS.map((group) => {
        const links = items.filter((item) => item.group === group);
        if (links.length === 0) return null;
        return (
          <details key={group} className="group" open={links.some((item) => item.href === activeHref)}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 text-sm font-semibold hover:bg-accent [&::-webkit-details-marker]:hidden">
              {group}
              <ChevronDown className="size-4 text-muted-foreground group-open:rotate-180" aria-hidden />
            </summary>
            <ul className="ms-3 space-y-1 border-s ps-2">{links.map(link)}</ul>
          </details>
        );
      })}
    </div>
  );
}

function Footer({ email, onNavigate }: { email: string | null; onNavigate?: () => void }) {
  return (
    <div className="mt-auto flex flex-col gap-1 border-t pt-3">
      <Link
        href="/"
        onNavigate={onNavigate}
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

type PanelNavProps = {
  items: PanelNavItem[];
  logoUrl: string | null;
  businessName: string;
  email: string | null;
};

function MobileNav({ items, logoUrl, businessName, email, pathname }: PanelNavProps & { pathname: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b bg-card px-4 lg:hidden">
        <Link href="/panel" className="min-w-0" aria-label="Inicio del panel">
          <Logo logoUrl={logoUrl} name={businessName} size={30} />
        </Link>
        <SheetTrigger asChild>
          <Button variant="outline" className="min-h-11 gap-2">
            <Menu aria-hidden /> Menú
          </Button>
        </SheetTrigger>
      </header>
      <SheetContent
        side="top"
        aria-describedby={undefined}
        showCloseButton={false}
        className={cn(styles.shell, "max-h-dvh gap-3 bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))]")}
      >
        <SheetHeader className="flex-row items-center justify-between p-0">
          <SheetTitle>Menú del panel</SheetTitle>
          <SheetClose asChild>
            <Button variant="ghost" size="icon" className="size-11" aria-label="Cerrar menú">
              <X aria-hidden />
            </Button>
          </SheetClose>
        </SheetHeader>
        <nav aria-label="Panel (menú)" className="min-h-0 flex-1 overflow-y-auto p-1">
          <NavLinks items={items} pathname={pathname} onNavigate={() => setOpen(false)} />
        </nav>
        <Footer email={email} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

export function PanelNav(props: PanelNavProps) {
  const { items, logoUrl, businessName, email } = props;
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <>
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col gap-4 border-r bg-card p-3 lg:flex",
          collapsed ? "w-[4.25rem]" : "w-[17rem]",
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b pb-3">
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
          <NavLinks key={pathname} items={items} pathname={pathname} />
        </nav>
        {!collapsed && <Footer email={email} />}
      </aside>

      <MobileNav key={pathname} {...props} pathname={pathname} />
    </>
  );
}
