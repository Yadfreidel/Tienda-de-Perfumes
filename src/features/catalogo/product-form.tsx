"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, Eye, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Price } from "@/components/product/price";
import { ProductImage } from "@/components/product/product-image";
import { ImageUpload } from "@/components/image-upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AdjustDialog } from "@/features/inventario/stock-dialogs";
import { usePanel } from "@/features/panel/panel-providers";
import { defaultVariant, variantLabel } from "@/features/tienda/variant";
import { GENDER_LABELS, type CatalogVariant } from "@/features/tienda/types";
import { can } from "@/lib/permissions/access";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { saveProduct } from "./actions";
import { parseNotes, productInputSchema } from "./schemas";

type VariantDraft = {
  rowKey?: string;
  id?: string;
  sku: string;
  barcode: string;
  kind: "bottle" | "decant";
  size_ml: string;
  normal_price: string;
  offer_price: string;
  initial_units?: string;
  initial_unit_cost?: string;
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

function variantKey(variant: VariantDraft) {
  return variant.id ?? variant.rowKey ?? "first";
}

const NONE = "__none";

const emptyVariant = (kind: "bottle" | "decant" = "bottle"): VariantDraft => ({
  sku: "",
  barcode: "",
  kind,
  size_ml: kind === "bottle" ? "100" : "10",
  normal_price: "",
  offer_price: "",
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
        normal_price: String(v.compare_at_price ?? v.retail_price),
        offer_price: v.compare_at_price === null ? "" : String(v.retail_price),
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
  if ((!options.data && options.error) || (!product.data && product.error)) {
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

type Option = { id: string; name: string };
type FieldError = { message: string; field?: string };

function fieldId(path: readonly PropertyKey[] = []) {
  const [field, index, attribute] = path;
  if (field === "variants")
    return typeof index === "number" && attribute ? "v-" + index + "-" + String(attribute) : "p-variants";
  return typeof field === "string" ? "p-" + field : undefined;
}

function BrandPicker({
  brands,
  value,
  onChange,
}: {
  brands: Option[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
  const term = normalize(search.trim());
  const results = brands.filter((brand) => normalize(brand.name).includes(term));
  function select(id: string) {
    onChange(id);
    setOpen(false);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setSearch("");
      }}
    >
      <DialogTrigger asChild>
        <Button id="p-brand_id" type="button" variant="outline" className="min-h-11 min-w-0 justify-between">
          <span className="truncate">{brands.find((brand) => brand.id === value)?.name ?? "Sin marca"}</span>
          <ChevronDown aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] grid-rows-[auto_auto_minmax(0,1fr)]">
        <DialogHeader>
          <DialogTitle>Elegir marca</DialogTitle>
          <DialogDescription>Selecciona una marca existente o deja el producto sin marca.</DialogDescription>
        </DialogHeader>
        <Input
          aria-label="Buscar marca"
          placeholder="Buscar marca"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <ul className="min-h-0 overflow-y-auto p-1">
          {!term && (
            <li>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 w-full justify-start"
                onClick={() => select("")}
              >
                Sin marca
              </Button>
            </li>
          )}
          {results.map((brand) => (
            <li key={brand.id}>
              <Button
                type="button"
                variant={brand.id === value ? "secondary" : "ghost"}
                className="h-auto min-h-11 w-full justify-start text-left whitespace-normal"
                onClick={() => select(brand.id)}
              >
                {brand.name}
              </Button>
            </li>
          ))}
          {!results.length && (
            <li className="p-2 text-sm text-muted-foreground" role="status">
              No hay marcas que coincidan.
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function CatalogPreview({ draft, brand, currency }: { draft: Draft; brand: string | null; currency: string }) {
  const variants: CatalogVariant[] = draft.variants
    .filter((variant) => variant.active)
    .map((variant, index) => ({
      id: variant.id ?? String(index),
      sku: variant.sku,
      kind: variant.kind,
      size_ml: Number(variant.size_ml),
      retail_price:
        variant.normal_price.trim() === "" ? NaN : Number(variant.offer_price.trim() || variant.normal_price),
      compare_at_price: variant.offer_price.trim() === "" ? null : Number(variant.normal_price),
      in_stock: false,
    }));
  const variant = defaultVariant({ variants: variants.filter((item) => item.size_ml > 0) });
  const name = draft.name.trim() || "Nombre del perfume";
  const notes = [...parseNotes(draft.notes_top), ...parseNotes(draft.notes_heart)].slice(0, 3);
  return (
    <div className="space-y-2">
      <article className="overflow-hidden rounded-xl border bg-card" aria-label="Tarjeta del catálogo">
        <div className="relative">
          <ProductImage src={draft.image_url} alt={name} brand={brand} sizes="288px" />
          {variants.some((variant) => variant.kind === "decant") && (
            <Badge variant="secondary" className="absolute top-2 left-2">
              Decants
            </Badge>
          )}
        </div>
        <div className="flex flex-col gap-1 p-4">
          {brand && <p className="truncate text-[0.7rem] tracking-[0.18em] text-muted-foreground uppercase">{brand}</p>}
          <h3 className="line-clamp-2 font-heading text-base leading-snug wrap-anywhere">{name}</h3>
          <p className="text-xs text-muted-foreground">
            {[variant && variantLabel(variant), draft.concentration].filter(Boolean).join(" · ")}
          </p>
          {notes.length > 0 && <p className="line-clamp-1 text-xs text-muted-foreground">{notes.join(", ")}</p>}
          <div className="pt-2">
            {variant && Number.isFinite(variant.retail_price) && variant.retail_price >= 0 ? (
              <Price amount={variant.retail_price} compareAt={variant.compare_at_price} symbol={currency} />
            ) : (
              <p className="text-sm text-muted-foreground">Precio por indicar</p>
            )}
          </div>
        </div>
      </article>
      <p className="text-xs text-muted-foreground">
        Vista de la tarjeta. La disponibilidad y la presentación que muestra la tienda dependen de las existencias.
      </p>
    </div>
  );
}

function AddUnitsButton({ variantId }: { variantId: string }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const stock = useQuery({
    queryKey: ["stock", "variant", variantId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await getBrowserSupabase()
        .from("inventory_levels")
        .select("variant_id, product_name, size_ml, remaining_ml")
        .eq("variant_id", variantId)
        .single();
      if (error) throw error;
      return {
        variant_id: variantId,
        product_name: data.product_name ?? "",
        size_ml: Number(data.size_ml),
        remaining_ml: Number(data.remaining_ml),
      };
    },
  });
  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        disabled={open && stock.isFetching}
        onClick={() => {
          if (open) void stock.refetch();
          else setOpen(true);
        }}
      >
        {open && stock.isFetching ? "Consultando existencias…" : "Agregar unidades"}
      </Button>
      {open && stock.isError && (
        <p role="alert" className="text-xs text-destructive">
          No se pudo consultar esta presentación. Intenta de nuevo.
        </p>
      )}
      {open && stock.data && !stock.isError && (
        <AdjustDialog
          row={stock.data}
          initialDirection="in"
          onClose={() => setOpen(false)}
          onDone={() => {
            void queryClient.invalidateQueries({ queryKey: ["stock"] });
            void queryClient.invalidateQueries({ queryKey: ["lots"] });
            void queryClient.invalidateQueries({ queryKey: ["inventory-alerts"] });
          }}
        />
      )}
    </div>
  );
}

function ProductFormInner({ initial, brands, categories }: { initial: Draft; brands: Option[]; categories: Option[] }) {
  const { access, currencySymbol } = usePanel();
  const queryClient = useQueryClient();
  const canPrice = can(access, "editar_precios");
  const canStock = can(access, "gestionar_inventario");
  const editing = Boolean(initial.id);
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState<FieldError | null>(null);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [publishAnnouncement, setPublishAnnouncement] = useState(false);
  const [announcementVariant, setAnnouncementVariant] = useState("");
  const [pending, start] = useTransition();
  const offerVariants = draft.variants.filter(
    (variant) =>
      variant.active &&
      variant.normal_price.trim() &&
      variant.offer_price.trim() &&
      Number(variant.offer_price) < Number(variant.normal_price),
  );
  const selectedOffer =
    offerVariants.find((variant) => variantKey(variant) === announcementVariant) ?? offerVariants[0];
  const hasActiveVariant = draft.variants.some((variant) => variant.active);
  const visibleInStore = draft.active && hasActiveVariant;
  const saving = useRef(false);
  const requestId = useRef<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const successHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (window.location.hash === "#precios") {
      document.getElementById("precios")?.scrollIntoView();
      document.getElementById("p-variants")?.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    if (saved) successHeading.current?.focus();
  }, [saved]);

  useEffect(() => {
    if (!error || pending) return;
    const control = error.field && document.getElementById(error.field);
    if (control instanceof HTMLElement && form.current?.contains(control)) {
      for (
        let section = control.closest("details");
        section;
        section = section.parentElement?.closest("details") ?? null
      ) {
        section.open = true;
      }
      control.focus();
    } else {
      document.getElementById("p-save-error")?.focus();
    }
  }, [error, pending]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    if (error?.field === "p-" + key) setError(null);
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function setVariant(index: number, patch: Partial<VariantDraft>) {
    if (
      error?.field === "p-variants" ||
      Object.keys(patch).some((key) => error?.field === fieldId(["variants", index, key]))
    ) {
      setError(null);
    }
    setDraft((current) => ({
      ...current,
      variants: current.variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)),
    }));
  }

  function addVariant(kind: VariantDraft["kind"]) {
    const row = { ...emptyVariant(kind), rowKey: crypto.randomUUID() };
    setError(null);
    setDraft((current) => ({ ...current, variants: [...current.variants, row] }));
  }

  function inputError(id: string) {
    return error?.field === id ? { "aria-invalid": true, "aria-describedby": id + "-error" } : {};
  }

  function fieldMessage(id: string) {
    return (
      error?.field === id && (
        <p id={id + "-error"} role="alert" className="text-xs text-destructive">
          {error.message}
        </p>
      )
    );
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current || uploading || saved) return;
    const missingNormal = draft.variants.findIndex((variant) => !variant.normal_price.trim());
    if (missingNormal >= 0) {
      setError({ message: "Indica el precio normal.", field: fieldId(["variants", missingNormal, "normal_price"]) });
      return;
    }
    function priceField(path: readonly PropertyKey[] = []) {
      const [section, index, key] = path;
      if (section !== "variants" || typeof index !== "number") return fieldId(path);
      if (key === "compare_at_price") return fieldId([section, index, "normal_price"]);
      if (key === "retail_price")
        return fieldId([section, index, draft.variants[index]?.offer_price.trim() ? "offer_price" : "normal_price"]);
      return fieldId(path);
    }
    const variants = draft.variants.map((variant) => ({
      id: variant.id,
      // El SKU debe llegar informado al RPC. Las presentaciones nuevas pueden autogenerarlo.
      sku: variant.id || variant.sku.trim() ? variant.sku : "L7-" + crypto.randomUUID().toUpperCase(),
      barcode: variant.barcode,
      kind: variant.kind,
      size_ml: variant.size_ml,
      retail_price: variant.offer_price.trim() || variant.normal_price,
      compare_at_price: variant.offer_price.trim() ? variant.normal_price : null,
      initial_units: !variant.id && variant.kind === "bottle" ? variant.initial_units : undefined,
      initial_unit_cost:
        !variant.id && variant.kind === "bottle" && Number(variant.initial_units) > 0
          ? variant.initial_unit_cost?.trim() || undefined
          : undefined,
      active: variant.active,
    }));
    const payload = {
      ...draft,
      brand_id: draft.brand_id || null,
      category_id: draft.category_id || null,
      notes_top: parseNotes(draft.notes_top),
      notes_heart: parseNotes(draft.notes_heart),
      notes_base: parseNotes(draft.notes_base),
      variants,
    };
    const parsed = productInputSchema.safeParse(payload);
    const issue = parsed.success ? undefined : parsed.error.issues[0];
    if (issue) {
      const invalidDiscount = issue.code === "custom" && issue.path[2] === "compare_at_price";
      setError({
        message: invalidDiscount ? "El precio de oferta debe ser menor que el precio normal." : issue.message,
        field: invalidDiscount ? fieldId(["variants", issue.path[1], "offer_price"]) : priceField(issue.path),
      });
      return;
    }
    if (publishAnnouncement && (!draft.active || !selectedOffer || !draft.image_url)) {
      setError(
        !draft.active
          ? { message: "Activa el producto para anunciar la oferta.", field: "p-active" }
          : !selectedOffer
            ? { message: "Indica un precio de oferta en una presentación activa.", field: "p-announcement" }
            : { message: "Sube una foto principal para publicar el anuncio.", field: "p-image_url" },
      );
      return;
    }
    const generated = variants.some((variant, i) => variant.sku !== draft.variants[i].sku);
    if (generated)
      setDraft((current) => ({
        ...current,
        variants: current.variants.map((variant, index) => ({ ...variant, sku: variants[index].sku })),
      }));
    saving.current = true;
    setError(null);
    start(async () => {
      try {
        const sku = publishAnnouncement ? variants[draft.variants.indexOf(selectedOffer)].sku.trim() : undefined;
        const result = await saveProduct(payload, (requestId.current ??= crypto.randomUUID()), sku);
        if (!result.ok) {
          setError({ message: result.error, field: priceField(result.path) });
          return;
        }
        void queryClient.invalidateQueries({ queryKey: ["products"] });
        void queryClient.invalidateQueries({ queryKey: ["stock"] });
        void queryClient.invalidateQueries({ queryKey: ["inventory-alerts"] });
        if (initial.id) void queryClient.invalidateQueries({ queryKey: ["product-edit", initial.id] });
        setSaved(true);
        toast.success(publishAnnouncement ? "Producto y anuncio guardados" : "Producto guardado");
      } catch {
        setError({
          message:
            "No se pudo confirmar el guardado. Puedes volver a enviar estos mismos datos sin duplicar la entrada.",
        });
      } finally {
        saving.current = false;
      }
    });
  }

  if (saved) {
    return (
      <section className="max-w-xl space-y-4 rounded-xl border bg-card p-5 sm:p-7">
        <CheckCircle2 className="size-7 text-success" aria-hidden />
        <h2 ref={successHeading} tabIndex={-1} className="text-xl font-semibold">
          Producto guardado
        </h2>
        <p className="text-sm text-muted-foreground">
          {draft.name} quedó {visibleInStore ? "visible en la tienda" : "oculto en la tienda"}.
        </p>
        <div className="flex flex-wrap gap-2">
          {editing ? (
            <Button asChild className="min-h-11">
              <Link href="/inventario/productos/nuevo">Agregar otro producto</Link>
            </Button>
          ) : (
            <Button
              type="button"
              className="min-h-11"
              onClick={() => {
                requestId.current = null;
                setDraft(initial);
                setSaved(false);
              }}
            >
              Agregar otro producto
            </Button>
          )}
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/inventario/productos">Volver al listado</Link>
          </Button>
        </div>
      </section>
    );
  }

  const brand = brands.find((option) => option.id === draft.brand_id)?.name ?? null;
  const preview = <CatalogPreview draft={draft} brand={brand} currency={currencySymbol} />;
  return (
    <form ref={form} onSubmit={onSubmit} noValidate aria-busy={pending}>
      <fieldset disabled={pending} className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(14rem,18rem)]">
        <div className="min-w-0 space-y-5">
          <section aria-labelledby="product-basics" className="grid gap-4 rounded-xl border bg-card p-4 sm:p-6">
            <h2 id="product-basics" className="text-lg font-semibold">
              Datos del perfume
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="p-name">Nombre (obligatorio)</Label>
                <Input
                  id="p-name"
                  className="h-11"
                  value={draft.name}
                  onChange={(event) => set("name", event.target.value)}
                  required
                  {...inputError("p-name")}
                />
                {fieldMessage("p-name")}
              </div>
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="p-brand_id">Marca</Label>
                <BrandPicker brands={brands} value={draft.brand_id} onChange={(value) => set("brand_id", value)} />
                {fieldMessage("p-brand_id")}
              </div>
            </div>
            <div id="p-image_url" tabIndex={-1}>
              <ImageUpload
                label="Foto principal"
                folder="products"
                value={draft.image_url}
                editPhoto
                quickUpload
                onBusyChange={setUploading}
                onChange={(url) => set("image_url", url)}
              />
              {fieldMessage("p-image_url")}
            </div>
            <details className="rounded-lg border bg-background lg:hidden">
              <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm font-medium">
                <Eye className="size-4" aria-hidden /> Vista previa
              </summary>
              <div className="p-3 pt-0">{preview}</div>
            </details>
          </section>

          <section
            id="precios"
            aria-labelledby="p-variants"
            className="scroll-mt-24 space-y-3 rounded-xl border bg-card p-4 sm:p-6"
          >
            <h2 id="p-variants" tabIndex={-1} className="text-lg font-semibold">
              Presentaciones y precios
            </h2>
            {fieldMessage("p-variants")}
            {editing && !canPrice && (
              <p className="text-xs text-warning">Sin permiso para cambiar precios de presentaciones existentes</p>
            )}
            {draft.variants.map((variant, index) => {
              const id = (key: keyof VariantDraft) => fieldId(["variants", index, key])!;
              const showInitialStock = canStock && !variant.id && variant.kind === "bottle";
              const skuField = (
                <div className="grid min-w-0 gap-1">
                  <Label htmlFor={id("sku")}>
                    {variant.id ? "SKU (obligatorio)" : "SKU (automático si se deja vacío)"}
                  </Label>
                  <Input
                    id={id("sku")}
                    className="h-11"
                    value={variant.sku}
                    required={Boolean(variant.id)}
                    onChange={(event) => setVariant(index, { sku: event.target.value })}
                    {...inputError(id("sku"))}
                  />
                  {fieldMessage(id("sku"))}
                </div>
              );
              return (
                <fieldset
                  key={variantKey(variant)}
                  className="min-w-0 space-y-3 rounded-lg border bg-background p-3 sm:p-4"
                >
                  <legend className="px-1 text-sm font-semibold">
                    {index === 0 ? "Primera presentación" : "Presentación " + (index + 1)}
                  </legend>
                  <div
                    className={
                      showInitialStock ? "grid gap-3 sm:grid-cols-2 xl:grid-cols-4" : "grid gap-3 sm:grid-cols-3"
                    }
                  >
                    <div className="grid min-w-0 gap-1">
                      <Label htmlFor={id("kind")}>Tipo</Label>
                      <Select
                        value={variant.kind}
                        onValueChange={(value) => setVariant(index, { kind: value as VariantDraft["kind"] })}
                      >
                        <SelectTrigger id={id("kind")} className="h-11 w-full" {...inputError(id("kind"))}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="bottle">Frasco</SelectItem>
                          <SelectItem value="decant">Decant</SelectItem>
                        </SelectContent>
                      </Select>
                      {fieldMessage(id("kind"))}
                    </div>
                    <div className="grid min-w-0 gap-1">
                      <Label htmlFor={id("size_ml")}>Tamaño en ml (obligatorio)</Label>
                      <Input
                        id={id("size_ml")}
                        className="h-11"
                        list={variant.kind + "-sizes"}
                        inputMode="decimal"
                        value={variant.size_ml}
                        required
                        onChange={(event) => setVariant(index, { size_ml: event.target.value })}
                        {...inputError(id("size_ml"))}
                      />
                      {fieldMessage(id("size_ml"))}
                    </div>
                    <div className="grid min-w-0 gap-1">
                      <Label htmlFor={id("normal_price")}>Precio normal, {currencySymbol}</Label>
                      <Input
                        id={id("normal_price")}
                        className="h-11"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={variant.normal_price}
                        required
                        disabled={!canPrice && Boolean(variant.id)}
                        onChange={(event) => setVariant(index, { normal_price: event.target.value })}
                        {...inputError(id("normal_price"))}
                      />
                      {fieldMessage(id("normal_price"))}
                    </div>
                    <div className="grid min-w-0 gap-1">
                      <Label htmlFor={id("offer_price")}>Precio de oferta (opcional)</Label>
                      <Input
                        id={id("offer_price")}
                        className="h-11"
                        inputMode="decimal"
                        disabled={!canPrice && Boolean(variant.id)}
                        value={variant.offer_price}
                        onChange={(event) => setVariant(index, { offer_price: event.target.value })}
                        {...inputError(id("offer_price"))}
                      />
                      {fieldMessage(id("offer_price"))}
                    </div>
                    {showInitialStock && (
                      <div className="grid min-w-0 content-start gap-1">
                        <Label htmlFor={id("initial_units")}>Cantidad inicial</Label>
                        <Input
                          id={id("initial_units")}
                          className="h-11"
                          inputMode="numeric"
                          placeholder="0"
                          value={variant.initial_units ?? ""}
                          onChange={(event) => setVariant(index, { initial_units: event.target.value })}
                          {...inputError(id("initial_units"))}
                        />
                        {fieldMessage(id("initial_units"))}
                      </div>
                    )}
                  </div>
                  {showInitialStock && Number(variant.initial_units) > 0 && (
                    <div className="grid min-w-0 gap-1 sm:max-w-64">
                      <Label htmlFor={id("initial_unit_cost")}>Costo por frasco, RD$ (obligatorio)</Label>
                      <Input
                        id={id("initial_unit_cost")}
                        className="h-11"
                        inputMode="decimal"
                        required
                        value={variant.initial_unit_cost ?? ""}
                        onChange={(event) => setVariant(index, { initial_unit_cost: event.target.value })}
                        {...inputError(id("initial_unit_cost"))}
                      />
                      {fieldMessage(id("initial_unit_cost"))}
                    </div>
                  )}
                  <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                    {variant.id && skuField}
                    <div className="flex items-end gap-2 sm:self-end">
                      <label className="flex min-h-11 items-center gap-2 text-sm">
                        <Switch checked={variant.active} onCheckedChange={(active) => setVariant(index, { active })} />{" "}
                        Activa
                      </label>
                      {!variant.id && draft.variants.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11"
                          aria-label="Quitar presentación"
                          onClick={() => {
                            setError(null);
                            setDraft((current) => ({
                              ...current,
                              variants: current.variants.filter((_, i) => i !== index),
                            }));
                          }}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      )}
                    </div>
                  </div>
                  {canStock && variant.id && variant.kind === "bottle" && <AddUnitsButton variantId={variant.id} />}
                  <details className="border-t pt-1">
                    <summary className="min-h-10 cursor-pointer py-2 text-sm font-medium">Más datos</summary>
                    <div className="grid gap-3 pt-1 sm:grid-cols-2">
                      {!variant.id && skuField}
                      <div className="grid min-w-0 gap-1">
                        <Label htmlFor={id("barcode")}>Código de barras</Label>
                        <Input
                          id={id("barcode")}
                          className="h-11"
                          inputMode="numeric"
                          value={variant.barcode}
                          onChange={(event) => setVariant(index, { barcode: event.target.value })}
                          {...inputError(id("barcode"))}
                        />
                        {fieldMessage(id("barcode"))}
                      </div>
                    </div>
                  </details>
                </fieldset>
              );
            })}
            <label className="flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 text-sm">
              Mostrar oferta al entrar a la tienda
              <Switch
                id="p-announcement"
                checked={publishAnnouncement}
                onCheckedChange={(value) => {
                  setPublishAnnouncement(value);
                  setError(null);
                }}
                {...inputError("p-announcement")}
              />
            </label>
            {fieldMessage("p-announcement")}
            {publishAnnouncement && offerVariants.length > 1 && (
              <label className="grid gap-1 text-sm">
                Presentación anunciada
                <select
                  className="min-h-10 rounded-md border bg-background px-3"
                  value={selectedOffer ? variantKey(selectedOffer) : ""}
                  onChange={(event) => setAnnouncementVariant(event.target.value)}
                >
                  {offerVariants.map((variant) => (
                    <option key={variantKey(variant)} value={variantKey(variant)}>
                      {variant.kind === "bottle" ? "Frasco" : "Decant"} {variant.size_ml} ml
                      {variant.sku ? ` · ${variant.sku}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <datalist id="bottle-sizes">
              {[30, 50, 75, 100, 125, 150, 200].map((size) => (
                <option key={size} value={size} />
              ))}
            </datalist>
            <datalist id="decant-sizes">
              {[2, 3, 5, 8, 10, 15].map((size) => (
                <option key={size} value={size} />
              ))}
            </datalist>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={draft.variants.length >= 20}
                onClick={() => addVariant("bottle")}
              >
                <Plus aria-hidden /> Frasco
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={draft.variants.length >= 20}
                onClick={() => addVariant("decant")}
              >
                <Plus aria-hidden /> Decant
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Los decants descuentan mililitros del frasco madre. Desactiva las presentaciones guardadas para conservar
              el historial de pedidos.
            </p>
          </section>

          <section aria-labelledby="product-classification" className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
            <h2 id="product-classification" className="text-lg font-semibold">
              Clasificación
            </h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="p-category_id">Categoría</Label>
                <Select
                  value={draft.category_id || NONE}
                  onValueChange={(value) => set("category_id", value === NONE ? "" : value)}
                >
                  <SelectTrigger id="p-category_id" className="h-11 w-full" {...inputError("p-category_id")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Sin categoría</SelectItem>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldMessage("p-category_id")}
              </div>
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="p-gender">Público</Label>
                <Select value={draft.gender} onValueChange={(value) => set("gender", value as Draft["gender"])}>
                  <SelectTrigger id="p-gender" className="h-11 w-full" {...inputError("p-gender")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(GENDER_LABELS).map(([key, label]) => (
                      <SelectItem key={key} value={key}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {fieldMessage("p-gender")}
              </div>
              <div className="grid min-w-0 gap-2">
                <Label htmlFor="p-concentration">Concentración</Label>
                <Input
                  id="p-concentration"
                  className="h-11"
                  list="concentrations"
                  value={draft.concentration}
                  onChange={(event) => set("concentration", event.target.value)}
                  {...inputError("p-concentration")}
                />
                <datalist id="concentrations">
                  {["EDT", "EDP", "Parfum", "Extrait", "EDC", "Aceite"].map((value) => (
                    <option key={value} value={value} />
                  ))}
                </datalist>
                {fieldMessage("p-concentration")}
              </div>
            </div>
          </section>

          <div className="divide-y rounded-xl border bg-card px-4 sm:px-6">
            <details>
              <summary className="cursor-pointer py-4 text-sm font-semibold">Descripción</summary>
              <div className="grid gap-2 pb-4">
                <Label htmlFor="p-description">Descripción del perfume</Label>
                <Textarea
                  id="p-description"
                  rows={3}
                  value={draft.description}
                  onChange={(event) => set("description", event.target.value)}
                  {...inputError("p-description")}
                />
                {fieldMessage("p-description")}
              </div>
            </details>
            <details>
              <summary className="cursor-pointer py-4 text-sm font-semibold">Notas olfativas</summary>
              <div className="grid gap-3 pb-4 sm:grid-cols-3">
                {(
                  [
                    ["notes_top", "Salida"],
                    ["notes_heart", "Corazón"],
                    ["notes_base", "Fondo"],
                  ] as const
                ).map(([key, label]) => {
                  const id = "p-" + key;
                  return (
                    <div key={key} className="grid min-w-0 gap-2">
                      <Label htmlFor={id}>{label}</Label>
                      <Input
                        id={id}
                        className="h-11"
                        placeholder="Separadas por coma"
                        value={draft[key]}
                        onChange={(event) => set(key, event.target.value)}
                        {...inputError(id)}
                      />
                      {fieldMessage(id)}
                    </div>
                  );
                })}
              </div>
            </details>
          </div>

          <section aria-labelledby="product-publication" className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
            <h2 id="product-publication" className="text-lg font-semibold">
              Publicación
            </h2>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 text-sm">
                Visible en la tienda{" "}
                <Switch
                  id="p-active"
                  checked={draft.active}
                  onCheckedChange={(value) => set("active", value)}
                  {...inputError("p-active")}
                />
              </label>
              <label className="flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 text-sm">
                Destacado en inicio{" "}
                <Switch checked={draft.featured} onCheckedChange={(value) => set("featured", value)} />
              </label>
            </div>
            {fieldMessage("p-active")}
            {error && !error.field && (
              <p id="p-save-error" role="alert" tabIndex={-1} className="text-sm text-destructive">
                {error.message}
              </p>
            )}
            {draft.active && !hasActiveVariant && (
              <p className="text-sm text-muted-foreground">
                Activa una presentación para que el producto aparezca en la tienda.
              </p>
            )}
            {error?.field && <p className="text-sm text-destructive">Revisa el campo señalado antes de guardar.</p>}
            <div className="flex flex-wrap gap-2 pt-2">
              <Button type="submit" size="lg" className="min-h-12" disabled={pending || uploading}>
                {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {pending ? "Guardando producto…" : visibleInStore ? "Guardar y publicar" : "Guardar oculto"}
              </Button>
              <Button asChild variant="ghost" className="min-h-12">
                <Link href="/inventario/productos">Volver al listado</Link>
              </Button>
            </div>
          </section>
        </div>

        <aside className="hidden min-w-0 space-y-3 self-start lg:sticky lg:top-6 lg:block" aria-label="Vista previa">
          <h2 className="text-lg font-semibold">Vista previa</h2>
          {preview}
        </aside>
      </fieldset>
    </form>
  );
}
