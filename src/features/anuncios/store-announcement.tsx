"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { AnnouncementCard } from "./announcement-card";
import type { DisplayAnnouncement } from "./model";
import styles from "./announcement.module.css";

const prefix = "limen7:announcements:";
const guestKey = prefix + "guest";
const lastAccountKey = prefix + "account";

function history(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function remember(key: string, id: string) {
  try {
    localStorage.setItem(key, JSON.stringify([...new Set([...history(key), id])]));
  } catch {
    // La sesión actual mantiene el límite aunque el navegador bloquee el almacenamiento.
  }
}

async function request(body: object, signal?: AbortSignal) {
  const response = await fetch("/api/anuncios", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
    keepalive: !signal,
  });
  if (!response.ok) throw new Error("Anuncios no disponibles");
  return (await response.json()) as { ad: DisplayAnnouncement | null; account: string | null };
}

function lastAccount(value?: string | null) {
  try {
    if (value !== undefined) {
      if (value) localStorage.setItem(lastAccountKey, value);
      else localStorage.removeItem(lastAccountKey);
    }
    return localStorage.getItem(lastAccountKey);
  } catch {
    return null;
  }
}

export function StoreAnnouncement({ currency }: { currency: string }) {
  const path = usePathname();
  const checkout = path === "/carrito" || path?.startsWith("/carrito/") || path === "/mayoreo/pedido";
  const accountPage = path === "/cuenta" || path?.startsWith("/cuenta/");
  const excluded = checkout || accountPage || path === "/mayoreo/solicitud";
  const [entry, setEntry] = useState<{ ad: DisplayAnnouncement; account: string | null } | null>(null);
  const checked = useRef(false);
  const recorded = useRef(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!path || excluded || checked.current) return;
    const controller = new AbortController();
    async function select() {
      const account = lastAccount();
      const { ad, account: selectedAccount } = await request(
        {
          select: true,
          guest: history(guestKey).slice(-10000),
          account,
          viewed: account ? history(prefix + account).slice(-250) : [],
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      checked.current = true;
      lastAccount(selectedAccount);
      if (!ad || (ad.endsAt && Date.parse(ad.endsAt) <= Date.now())) return;
      if (history(guestKey).includes(ad.id) || (selectedAccount && history(prefix + selectedAccount).includes(ad.id)))
        return;
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setEntry({ ad, account: selectedAccount });
    }
    void select().catch(() => {});
    return () => controller.abort();
  }, [path, excluded]);

  useEffect(() => {
    if (!accountPage) return;
    const guest = history(guestKey).slice(-10000);
    if (!guest.length) return;
    const controller = new AbortController();
    void request({ select: false, guest }, controller.signal).catch(() => {});
    return () => controller.abort();
  }, [accountPage]);

  useEffect(() => {
    if (!entry?.ad.endsAt) return;
    const deadline = Date.parse(entry.ad.endsAt);
    let timer: ReturnType<typeof setTimeout>;
    function checkExpiry() {
      const remaining = deadline - Date.now();
      if (remaining <= 0) setEntry(null);
      else timer = setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
    }
    timer = setTimeout(checkExpiry, Math.min(2_147_483_647, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [entry]);

  function registerView() {
    if (!entry || recorded.current) return;
    recorded.current = true;
    remember(entry.account ? prefix + entry.account : guestKey, entry.ad.id);
    if (entry.account) {
      void request({ select: false, viewed: [entry.ad.id], account: entry.account }).catch(() => {});
    }
  }

  const close = () => setEntry(null);
  return (
    <Dialog open={!!entry && !excluded} onOpenChange={(open) => !open && close()}>
      {entry && !excluded && (
        <DialogContent
          aria-describedby={undefined}
          showCloseButton={false}
          className="max-h-[calc(100dvh-2rem)] max-w-[min(44rem,calc(100%-2rem))] gap-0 overflow-y-auto border border-[#aaa39a] bg-[#080808] p-0 sm:max-w-[min(44rem,calc(100%-2rem))]"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            closeButton.current?.focus();
            registerView();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = previousFocus.current;
            if (target && target !== document.body && target.isConnected) target.focus();
            else document.getElementById("contenido")?.focus({ preventScroll: true });
          }}
        >
          <button
            ref={closeButton}
            type="button"
            aria-label="Cerrar anuncio"
            className="absolute top-2 right-2 z-10 grid size-11 place-items-center rounded-full bg-black/75 text-white focus-visible:outline focus-visible:outline-white"
            onClick={close}
          >
            <X aria-hidden className="size-5" />
          </button>
          <AnnouncementCard
            ad={entry.ad}
            currency={currency}
            title={<DialogTitle className={styles.title}>{entry.ad.title}</DialogTitle>}
            action={
              !entry.ad.destination ? null : entry.ad.destination.startsWith("/") ? (
                <Link href={entry.ad.destination} className={styles.cta} onClick={close}>
                  {entry.ad.label}
                </Link>
              ) : (
                <a href={entry.ad.destination} className={styles.cta} onClick={close}>
                  {entry.ad.label}
                </a>
              )
            }
            dismiss={
              <button type="button" className={styles.dismiss} onClick={close}>
                Seguir explorando
              </button>
            }
          />
        </DialogContent>
      )}
    </Dialog>
  );
}
