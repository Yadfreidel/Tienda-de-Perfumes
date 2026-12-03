"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { isSupabaseConfigured } from "@/lib/env";
import { formatMoney } from "@/lib/format/money";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { escapeLike } from "./normalize";

type Suggestion = { slug: string; name: string; brand_name: string | null; min_price: number };

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Buscador con sugerencias en vivo (nombre, marca o notas). */
export function SearchBox({
  className,
  currencySymbol,
  defaultValue = "",
  autoFocus = false,
  onDone,
}: {
  className?: string;
  currencySymbol: string;
  defaultValue?: string;
  autoFocus?: boolean;
  onDone?: () => void;
}) {
  const router = useRouter();
  const listId = useId();
  const [q, setQ] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const term = useDebounced(q.trim(), 250);

  const { data = [], isFetching } = useQuery({
    queryKey: ["search-suggestions", term],
    enabled: isSupabaseConfigured && term.length >= 2,
    queryFn: async (): Promise<Suggestion[]> => {
      const { data, error } = await getBrowserSupabase()
        .from("catalog_products")
        .select("slug, name, brand_name, min_price")
        .ilike("search_text", `%${escapeLike(term.toLowerCase())}%`)
        .order("sold_count", { ascending: false })
        .limit(6);
      if (error) throw error;
      return data.map((d) => ({
        slug: d.slug ?? "",
        name: d.name ?? "",
        brand_name: d.brand_name,
        min_price: Number(d.min_price ?? 0),
      }));
    },
  });

  const showList = open && term.length >= 2;

  function submit(value: string) {
    setOpen(false);
    onDone?.();
    router.push(value ? `/catalogo?q=${encodeURIComponent(value)}` : "/catalogo");
  }

  return (
    <form
      role="search"
      className={cn("relative", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const s = data[active];
        if (showList && s) {
          setOpen(false);
          onDone?.();
          router.push(`/producto/${s.slug}`);
        } else submit(q.trim());
      }}
    >
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, data.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, -1));
          } else if (e.key === "Escape") setOpen(false);
        }}
        placeholder="Buscar perfume, marca o nota…"
        aria-label="Buscar productos"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        className="h-11 pr-9 pl-9"
      />
      {isFetching && (
        <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
      )}
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute top-full right-0 left-0 z-50 mt-1 overflow-hidden rounded-lg border bg-popover shadow-xl"
        >
          {data.length === 0 && !isFetching && (
            <li className="px-3 py-3 text-sm text-muted-foreground">Sin resultados para “{term}”.</li>
          )}
          {data.map((s, i) => (
            <li key={s.slug} role="option" aria-selected={i === active}>
              <Link
                href={`/producto/${s.slug}`}
                onClick={() => {
                  setOpen(false);
                  onDone?.();
                }}
                className={cn(
                  "flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-accent",
                  i === active && "bg-accent",
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate">{s.name}</span>
                  {s.brand_name && <span className="block truncate text-xs text-muted-foreground">{s.brand_name}</span>}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatMoney(s.min_price, currencySymbol)}
                </span>
              </Link>
            </li>
          ))}
          {data.length > 0 && (
            <li>
              <button
                type="submit"
                className="flex min-h-11 w-full items-center gap-2 border-t px-3 text-left text-sm text-primary hover:bg-accent"
              >
                <Search className="size-4" /> Ver todos los resultados
              </button>
            </li>
          )}
        </ul>
      )}
    </form>
  );
}
