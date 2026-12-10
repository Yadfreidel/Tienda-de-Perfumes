"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { ProductImage } from "@/components/product/product-image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { usePanel } from "@/features/panel/panel-providers";
import { variantLabel } from "@/features/tienda/variant";
import { formatMoney } from "@/lib/format/money";
import { can } from "@/lib/permissions/access";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { setProductActive } from "./actions";

const PAGE = 25;

async function fetchProducts(search: string, page: number) {
  let q = getBrowserSupabase()
    .from("products")
    .select(
      "id, name, slug, active, featured, image_url, brands(name), categories(name), product_variants(id, sku, kind, size_ml, retail_price, active)",
      { count: "exact" },
    )
    .order("name");
  const s = search.trim().replace(/[,()%*\\]/g, " ");
  if (s) q = q.ilike("name", `%${s}%`);
  const from = (page - 1) * PAGE;
  const { data, error, count } = await q.range(from, from + PAGE - 1);
  if (error) throw error;
  return { rows: data, total: count ?? 0 };
}

export function ProductsTable() {
  const { access, currencySymbol } = usePanel();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({
    queryKey: ["products", search, page],
    queryFn: () => fetchProducts(search, page),
    placeholderData: keepPreviousData,
  });
  const toggle = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const r = await setProductActive(id, active);
      if (!r.ok) throw new Error(r.error);
    },
    onSuccess: (_d, v) => {
      toast.success(v.active ? "Producto activado" : "Producto desactivado (ya no se muestra en la tienda)");
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nombre"
            aria-label="Buscar productos"
            className="h-11 pl-9"
          />
        </div>
        <Button asChild className="min-h-11 gap-2">
          <Link href="/inventario/productos/nuevo">
            <Plus className="size-4" /> Nuevo producto
          </Link>
        </Button>
      </div>

      {error && <p className="text-destructive">{(error as Error).message}</p>}
      {isLoading && <Skeleton className="h-64 rounded-xl" />}
      {data?.rows.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No hay productos.</p>
      )}

      <ul className="grid gap-2">
        {data?.rows.map((p) => {
          const variants = [...p.product_variants].sort((a, b) =>
            a.kind === b.kind ? b.size_ml - a.size_ml : a.kind === "bottle" ? -1 : 1,
          );
          return (
            <li
              key={p.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3"
              data-testid="product-row"
            >
              <div className="w-14 shrink-0 overflow-hidden rounded-lg">
                <ProductImage src={p.image_url} alt={p.name} sizes="56px" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {p.name}
                  {p.featured && (
                    <Badge variant="secondary" className="ml-2">
                      Destacado
                    </Badge>
                  )}
                  {!p.active && (
                    <Badge variant="outline" className="ml-2">
                      Inactivo
                    </Badge>
                  )}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[p.brands?.name, p.categories?.name].filter(Boolean).join(" · ")}
                </p>
                <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                  {variants.map((v) => (
                    <span key={v.id} className={v.active ? "" : "line-through"}>
                      {variantLabel({ kind: v.kind === "decant" ? "decant" : "bottle", size_ml: v.size_ml })}:{" "}
                      {formatMoney(v.retail_price, currencySymbol)}
                    </span>
                  ))}
                </p>
              </div>
              <label className="flex min-h-11 items-center gap-2 text-xs text-muted-foreground">
                <span className="hidden sm:inline">Activo</span>
                <Switch
                  checked={p.active}
                  disabled={toggle.isPending}
                  onCheckedChange={(v) => toggle.mutate({ id: p.id, active: v })}
                  aria-label={`${p.active ? "Desactivar" : "Activar"} ${p.name}`}
                />
              </label>
              {can(access, "editar_precios") && (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/inventario/productos/${p.id}#precios`}>Poner en oferta</Link>
                </Button>
              )}
              <Button asChild variant="ghost" size="icon" className="size-11">
                <Link href={`/inventario/productos/${p.id}`} aria-label={`Editar ${p.name}`}>
                  <Pencil className="size-4" />
                </Link>
              </Button>
            </li>
          );
        })}
      </ul>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" className="min-h-11" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            {page} / {pages}
          </span>
          <Button variant="outline" className="min-h-11" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Siguiente
          </Button>
        </div>
      )}
    </div>
  );
}
