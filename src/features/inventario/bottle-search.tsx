"use client";

import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useDebounced } from "@/hooks/use-debounced";
import { cn } from "@/lib/utils";
import { searchBottles, type BottleOption } from "./queries";

/** Buscador de frascos por nombre, marca o código (o escaneando el código de barras). */
export function BottleSearch({
  onSelect,
  placeholder = "Buscar perfume, marca o código",
  autoFocus,
}: {
  onSelect: (b: BottleOption) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const search = useDebounced(text, 250);
  const { data = [], isFetching } = useQuery({
    queryKey: ["bottle-search", search],
    queryFn: () => searchBottles(search),
    enabled: open,
    staleTime: 30_000,
  });

  function choose(b: BottleOption) {
    onSelect(b);
    setText("");
    setOpen(false);
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-label={placeholder}
        autoFocus={autoFocus}
        value={text}
        placeholder={placeholder}
        className="h-11 pl-9"
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, data.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && data[active]) {
            e.preventDefault();
            choose(data[active]);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute z-50 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg"
        >
          {data.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">{isFetching ? "Buscando…" : "Sin resultados"}</li>
          )}
          {data.map((b, i) => (
            <li
              key={b.variant_id}
              role="option"
              aria-selected={i === active}
              className={cn(
                "flex min-h-11 cursor-pointer flex-col justify-center rounded-md px-3 py-1.5 text-sm",
                i === active && "bg-accent",
              )}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(b)}
            >
              <span>
                {b.product_name} · {b.size_ml} ml
              </span>
              <span className="text-xs text-muted-foreground">{[b.brand_name, b.sku].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
