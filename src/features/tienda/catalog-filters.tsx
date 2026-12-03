"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { GENDER_LABELS, SORT_OPTIONS, type Brand, type CatalogFilters, type Category } from "./types";
import styles from "./storefront.module.css";

const ALL = "__all";

function toQuery(f: Partial<CatalogFilters>): string {
  const sp = new URLSearchParams();
  if (f.q) sp.set("q", f.q);
  if (f.categoria) sp.set("categoria", f.categoria);
  if (f.marca) sp.set("marca", f.marca);
  if (f.genero) sp.set("genero", f.genero);
  if (f.decants) sp.set("decants", "1");
  if (f.disponible) sp.set("disponible", "1");
  if (f.min !== undefined) sp.set("min", String(f.min));
  if (f.max !== undefined) sp.set("max", String(f.max));
  if (f.orden && f.orden !== "novedad") sp.set("orden", f.orden);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

function useApply() {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  return {
    pending,
    apply: (f: Partial<CatalogFilters>) => start(() => router.push(`${pathname}${toQuery(f)}`, { scroll: false })),
  };
}

function FilterFields({
  filters,
  categories,
  brands,
  onApply,
}: {
  filters: CatalogFilters;
  categories: Category[];
  brands: Brand[];
  onApply: (f: Partial<CatalogFilters>) => void;
}) {
  const [min, setMin] = useState(filters.min?.toString() ?? "");
  const [max, setMax] = useState(filters.max?.toString() ?? "");
  const set = (patch: Partial<CatalogFilters>) => onApply({ ...filters, ...patch, pagina: 1 });

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-2">
        <Label htmlFor="f-genero">Para</Label>
        <Select
          value={filters.genero ?? ALL}
          onValueChange={(v) => set({ genero: v === ALL ? undefined : (v as CatalogFilters["genero"]) })}
        >
          <SelectTrigger id="f-genero" className="h-11 w-full rounded-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos</SelectItem>
            {Object.entries(GENDER_LABELS).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="f-categoria">Categoría</Label>
        <Select value={filters.categoria ?? ALL} onValueChange={(v) => set({ categoria: v === ALL ? undefined : v })}>
          <SelectTrigger id="f-categoria" className="h-11 w-full rounded-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.id} value={c.slug}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="f-marca">Marca</Label>
        <Select value={filters.marca ?? ALL} onValueChange={(v) => set({ marca: v === ALL ? undefined : v })}>
          <SelectTrigger id="f-marca" className="h-11 w-full rounded-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas</SelectItem>
            {brands.map((b) => (
              <SelectItem key={b.id} value={b.slug}>
                {b.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const toNum = (v: string) =>
            v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Math.max(0, Number(v));
          set({ min: toNum(min), max: toNum(max) });
        }}
      >
        <span className="text-sm font-medium">Precio (RD$)</span>
        <div className="flex items-center gap-2">
          <Input
            aria-label="Precio mínimo"
            inputMode="numeric"
            placeholder="Mín."
            value={min}
            onChange={(e) => setMin(e.target.value)}
            className="h-11"
          />
          <span className="text-muted-foreground">–</span>
          <Input
            aria-label="Precio máximo"
            inputMode="numeric"
            placeholder="Máx."
            value={max}
            onChange={(e) => setMax(e.target.value)}
            className="h-11"
          />
        </div>
        <Button type="submit" variant="secondary" className="min-h-11">
          Aplicar precio
        </Button>
      </form>

      <Label className="flex min-h-11 items-center justify-between gap-3">
        Solo disponibles
        <Switch checked={Boolean(filters.disponible)} onCheckedChange={(v) => set({ disponible: v || undefined })} />
      </Label>

      <Label className="flex min-h-11 items-center justify-between gap-3">
        Solo con decants
        <Switch checked={Boolean(filters.decants)} onCheckedChange={(v) => set({ decants: v || undefined })} />
      </Label>

      <Button
        type="button"
        variant="ghost"
        className="min-h-11 gap-2"
        onClick={() => onApply({ q: filters.q, orden: filters.orden, pagina: 1 })}
      >
        <X className="size-4" /> Limpiar filtros
      </Button>
    </div>
  );
}

/** Filtros fijos a la izquierda en PC. */
export function CatalogSidebar(props: { filters: CatalogFilters; categories: Category[]; brands: Brand[] }) {
  const { apply } = useApply();
  return (
    <aside className="sticky top-24 hidden self-start lg:block" aria-label="Filtros">
      <h2 className="mb-4 font-heading text-lg tracking-wider">Filtros</h2>
      <FilterFields key={JSON.stringify(props.filters)} {...props} onApply={apply} />
    </aside>
  );
}

/** Botón "Filtros" (celular/tablet) + selector de orden. */
export function CatalogToolbar(props: {
  filters: CatalogFilters;
  categories: Category[];
  brands: Brand[];
  total: number;
}) {
  const { apply, pending } = useApply();
  const [open, setOpen] = useState(false);
  const active = [
    props.filters.categoria,
    props.filters.marca,
    props.filters.genero,
    props.filters.decants,
    props.filters.disponible,
    props.filters.min,
    props.filters.max,
  ].filter((v) => v !== undefined).length;

  return (
    <div className={styles.toolbar}>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {pending ? <Loader2 className="inline size-4 animate-spin" /> : `${props.total} producto(s)`}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" className={styles.filterButton}>
              <SlidersHorizontal className="size-4" /> Filtros{active > 0 ? ` (${active})` : ""}
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[85vw] max-w-sm overflow-y-auto p-4">
            <SheetHeader className="p-0">
              <SheetTitle>Filtros</SheetTitle>
            </SheetHeader>
            <FilterFields
              filters={props.filters}
              categories={props.categories}
              brands={props.brands}
              onApply={(f) => {
                apply(f);
                setOpen(false);
              }}
            />
          </SheetContent>
        </Sheet>
        <Select
          value={props.filters.orden}
          onValueChange={(v) => apply({ ...props.filters, orden: v as CatalogFilters["orden"], pagina: 1 })}
        >
          <SelectTrigger className="h-11 w-36 rounded-full min-[420px]:w-44 sm:w-56" aria-label="Ordenar por">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {Object.entries(SORT_OPTIONS).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

export { toQuery as catalogQuery };
