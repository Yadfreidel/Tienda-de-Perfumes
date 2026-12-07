"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ImageUpload } from "@/components/image-upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { usePanel } from "@/features/panel/panel-providers";
import { GENDER_LABELS } from "@/features/tienda/types";
import { can } from "@/lib/permissions/access";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { saveProduct } from "./actions";
import { parseNotes, productInputSchema } from "./schemas";

type VariantDraft = {
  id?: string;
  sku: string;
  barcode: string;
  kind: "bottle" | "decant";
  size_ml: string;
  retail_price: string;
  compare_at_price: string;
  active: boolean;
};

type Draft = {
  id?: string;
  name: string;
  brand_id: string;
  category_id: string;
  gender: "hombre" | "mujer" | "unisex";
  concentration: string;
  description: string;
  notes_top: string;
  notes_heart: string;
  notes_base: string;
  image_url: string | null;
  featured: boolean;
  active: boolean;
  variants: VariantDraft[];
};

const NONE = "__none";

const emptyVariant = (kind: "bottle" | "decant" = "bottle", sku = ""): VariantDraft => ({
  sku,
  barcode: "",
  kind,
  size_ml: kind === "bottle" ? "100" : "10",
  retail_price: "",
  compare_at_price: "",
  active: true,
});

const EMPTY: Draft = {
  name: "",
  brand_id: "",
  category_id: "",
  gender: "unisex",
  concentration: "EDP",
  description: "",
  notes_top: "",
  notes_heart: "",
  notes_base: "",
  image_url: null,
  featured: false,
  active: true,
  variants: [emptyVariant()],
};

async function loadOptions() {
  const supabase = getBrowserSupabase();
  const [brands, categories] = await Promise.all([
    supabase.from("brands").select("id, name").order("name"),
    supabase.from("categories").select("id, name").order("sort_order"),
  ]);
  if (brands.error) throw brands.error;
  if (categories.error) throw categories.error;
  return { brands: brands.data, categories: categories.data };
}

async function loadProduct(id: string): Promise<Draft> {
  const { data, error } = await getBrowserSupabase()
    .from("products")
    .select("*, product_variants(id, sku, barcode, kind, size_ml, retail_price, compare_at_price, active)")
    .eq("id", id)
    .single();
  if (error) throw error;
  return {
    id: data.id,
    name: data.name,
    brand_id: data.brand_id ?? "",
    category_id: data.category_id ?? "",
    gender: data.gender as Draft["gender"],
    concentration: data.concentration ?? "",
    description: data.description ?? "",
    notes_top: data.notes_top.join(", "),
    notes_heart: data.notes_heart.join(", "),
    notes_base: data.notes_base.join(", "),
    image_url: data.image_url,
    featured: data.featured,
    active: data.active,
    variants: data.product_variants
      .sort((a, b) => (a.kind === b.kind ? b.size_ml - a.size_ml : a.kind === "bottle" ? -1 : 1))
      .map((v) => ({
        id: v.id,
        sku: v.sku,
        barcode: v.barcode ?? "",
        kind: v.kind as VariantDraft["kind"],
        size_ml: String(v.size_ml),
        retail_price: String(v.retail_price),
        compare_at_price: v.compare_at_price === null ? "" : String(v.compare_at_price),
        active: v.active,
      })),
  };
}

export function ProductForm({ productId }: { productId?: string }) {
  const options = useQuery({ queryKey: ["catalog-options"], queryFn: loadOptions });
  const product = useQuery({
    queryKey: ["product-edit", productId],
    queryFn: () => loadProduct(productId!),
    enabled: Boolean(productId),
  });

  if (options.isLoading || (productId && product.isLoading)) return <Skeleton className="h-[600px] rounded-xl" />;
  if (options.error || product.error) {
    return <p className="text-destructive">No se pudo cargar: {((options.error ?? product.error) as Error).message}</p>;
  }
  return (
    <ProductFormInner
      key={productId ?? "new"}
      initial={product.data ?? EMPTY}
      brands={options.data!.brands}
      categories={options.data!.categories}
    />
  );
}

function ProductFormInner({
  initial,
  brands,
  categories,
}: {
  initial: Draft;
  brands: { id: string; name: string }[];
  categories: { id: string; name: string }[];
}) {
  const router = useRouter();
  const { access } = usePanel();
  const canPrice = can(access, "editar_precios");
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const setVariant = (i: number, patch: Partial<VariantDraft>) =>
    setDraft((d) => ({ ...d, variants: d.variants.map((v, j) => (j === i ? { ...v, ...patch } : v)) }));

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      id: draft.id,
      name: draft.name,
      brand_id: draft.brand_id || null,
      category_id: draft.category_id || null,
      gender: draft.gender,
      concentration: draft.concentration,
      description: draft.description,
      notes_top: parseNotes(draft.notes_top),
      notes_heart: parseNotes(draft.notes_heart),
      notes_base: parseNotes(draft.notes_base),
      image_url: draft.image_url,
      featured: draft.featured,
      active: draft.active,
      variants: draft.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        barcode: v.barcode,
        kind: v.kind,
        size_ml: v.size_ml,
        retail_price: v.retail_price,
        compare_at_price: v.compare_at_price === "" ? null : v.compare_at_price,
        active: v.active,
      })),
    };
    const parsed = productInputSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(`${issue.path.includes("variants") ? "Presentaciones: " : ""}${issue.message}`);
      return;
    }
    setError(null);
    start(async () => {
      const r = await saveProduct(payload);
      if (!r.ok) {
        setError(r.error);
        toast.error(r.error);
        return;
      }
      toast.success("Producto guardado");
      router.push("/inventario/productos");
    });
  }

  const skuBase = draft.name
    .normalize("NFD")
    .replace(/[^A-Za-z ]/g, "")
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .join("");

  return (
    <form onSubmit={onSubmit} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]" noValidate>
      <div className="flex flex-col gap-6">
        <section aria-labelledby="product-basics" className="grid gap-4 rounded-xl border bg-card p-4 sm:p-6">
          <h2 id="product-basics" className="text-lg font-semibold">
            Datos básicos
          </h2>
          <div className="grid gap-2">
            <Label htmlFor="p-name">Nombre</Label>
            <Input
              id="p-name"
              className="h-11"
              value={draft.name}
              onChange={(e) => set("name", e.target.value)}
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="p-brand">Marca</Label>
              <Select value={draft.brand_id || NONE} onValueChange={(v) => set("brand_id", v === NONE ? "" : v)}>
                <SelectTrigger id="p-brand" className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Sin marca</SelectItem>
                  {brands.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="p-cat">Categoría</Label>
              <Select value={draft.category_id || NONE} onValueChange={(v) => set("category_id", v === NONE ? "" : v)}>
                <SelectTrigger id="p-cat" className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Sin categoría</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="p-gender">Para</Label>
              <Select value={draft.gender} onValueChange={(v) => set("gender", v as Draft["gender"])}>
                <SelectTrigger id="p-gender" className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(GENDER_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="p-conc">Concentración</Label>
              <Input
                id="p-conc"
                className="h-11"
                list="concentrations"
                value={draft.concentration}
                onChange={(e) => set("concentration", e.target.value)}
              />
              <datalist id="concentrations">
                {["EDT", "EDP", "Parfum", "Extrait", "EDC", "Aceite"].map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="p-desc">Descripción</Label>
            <Textarea
              id="p-desc"
              rows={3}
              value={draft.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </div>
        </section>

        <section
          aria-labelledby="product-variants"
          className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 sm:p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="product-variants" className="text-lg font-semibold">
              Presentaciones y precios
            </h2>
            {!canPrice && <span className="text-xs text-warning">Sin permiso para cambiar precios</span>}
          </div>
          {draft.variants.map((v, i) => (
            <div key={v.id ?? `new-${i}`} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-6">
              <div className="grid gap-1 sm:col-span-2">
                <Label className="text-xs">Tipo</Label>
                <Select value={v.kind} onValueChange={(k) => setVariant(i, { kind: k as VariantDraft["kind"] })}>
                  <SelectTrigger className="h-11 w-full" aria-label="Tipo de presentación">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bottle">Frasco</SelectItem>
                    <SelectItem value="decant">Decant</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">ml</Label>
                <Input
                  className="h-11"
                  inputMode="decimal"
                  value={v.size_ml}
                  onChange={(e) => setVariant(i, { size_ml: e.target.value })}
                  aria-label="Mililitros"
                />
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">Precio</Label>
                <Input
                  className="h-11"
                  inputMode="decimal"
                  value={v.retail_price}
                  disabled={!canPrice && Boolean(v.id)}
                  onChange={(e) => setVariant(i, { retail_price: e.target.value })}
                  aria-label="Precio al detalle"
                />
              </div>
              <div className="grid gap-1 sm:col-span-2">
                <Label className="text-xs">Precio anterior (oferta)</Label>
                <Input
                  className="h-11"
                  inputMode="decimal"
                  placeholder="Opcional"
                  value={v.compare_at_price}
                  disabled={!canPrice && Boolean(v.id)}
                  onChange={(e) => setVariant(i, { compare_at_price: e.target.value })}
                  aria-label="Precio anterior"
                />
              </div>
              <div className="grid gap-1 sm:col-span-3">
                <Label className="text-xs">SKU</Label>
                <Input
                  className="h-11"
                  value={v.sku}
                  onChange={(e) => setVariant(i, { sku: e.target.value })}
                  aria-label="SKU"
                />
              </div>
              <div className="grid gap-1 sm:col-span-2">
                <Label className="text-xs">Código de barras</Label>
                <Input
                  className="h-11"
                  inputMode="numeric"
                  value={v.barcode}
                  onChange={(e) => setVariant(i, { barcode: e.target.value })}
                  aria-label="Código de barras"
                />
              </div>
              <div className="flex items-end justify-between gap-2">
                <label className="flex min-h-11 items-center gap-2 text-xs">
                  <Switch
                    checked={v.active}
                    onCheckedChange={(a) => setVariant(i, { active: a })}
                    aria-label="Presentación activa"
                  />
                  Activa
                </label>
                {!v.id && draft.variants.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11"
                    aria-label="Quitar presentación"
                    onClick={() => setDraft((d) => ({ ...d, variants: d.variants.filter((_, j) => j !== i) }))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-2"
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  variants: [...d.variants, emptyVariant("bottle", `L7-${skuBase}-${d.variants.length + 1}`)],
                }))
              }
            >
              <Plus className="size-4" /> Frasco
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-2"
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  variants: [...d.variants, emptyVariant("decant", `L7-${skuBase}-D${d.variants.length + 1}`)],
                }))
              }
            >
              <Plus className="size-4" /> Decant
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Las presentaciones no se borran: se desactivan, para conservar el historial de pedidos. Los decants se
            descuentan mililitros del frasco madre. Consulta los lotes en Existencias.
          </p>
        </section>
        <section aria-labelledby="product-media" className="grid gap-4 rounded-xl border bg-card p-4 sm:p-6">
          <h2 id="product-media" className="text-lg font-semibold">
            Fotos y notas
          </h2>
          <ImageUpload
            editPhoto
            label="Foto principal"
            folder="products"
            value={draft.image_url}
            onChange={(url) => set("image_url", url)}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            {(["notes_top", "notes_heart", "notes_base"] as const).map((k) => (
              <div key={k} className="grid gap-2">
                <Label htmlFor={k}>
                  Notas de {k === "notes_top" ? "salida" : k === "notes_heart" ? "corazón" : "fondo"}
                </Label>
                <Input
                  id={k}
                  className="h-11"
                  placeholder="Separadas por coma"
                  value={draft[k]}
                  onChange={(e) => set(k, e.target.value)}
                />
              </div>
            ))}
          </div>
        </section>
      </div>

      <aside className="flex flex-col gap-4 xl:sticky xl:top-6 xl:self-start">
        <section aria-labelledby="product-publication" className="flex flex-col gap-4 rounded-xl border bg-card p-4">
          <h2 id="product-publication" className="text-lg font-semibold">
            Publicación
          </h2>
          <label className="flex min-h-11 items-center justify-between gap-2 text-sm">
            Visible en la tienda
            <Switch checked={draft.active} onCheckedChange={(v) => set("active", v)} />
          </label>
          <label className="flex min-h-11 items-center justify-between gap-2 text-sm">
            Destacado en inicio
            <Switch checked={draft.featured} onCheckedChange={(v) => set("featured", v)} />
          </label>
        </section>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="min-h-12" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}{" "}
          {pending ? "Guardando producto…" : "Guardar producto"}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => router.back()}>
          Cancelar
        </Button>
      </aside>
    </form>
  );
}
