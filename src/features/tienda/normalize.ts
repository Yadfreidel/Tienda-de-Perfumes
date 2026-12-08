/**
 * Convierte filas de la base (jsonb, nulos) en tipos seguros para la interfaz.
 */
import type { Json, Tables } from "@/lib/supabase/database.types";
import type { SpecialDay } from "@/features/horario/store-status";
import type {
  BankAccount,
  CatalogFilters,
  CatalogProduct,
  CatalogVariant,
  Gender,
  ShippingZone,
  SocialKey,
  SortKey,
  StoreSettings,
} from "./types";
import { SORT_OPTIONS } from "./types";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strOrNull = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : null);

export const DEFAULT_SETTINGS: StoreSettings = {
  business_name: "Limen 7 Fragrances",
  slogan: "The Art of Presence.",
  description: null,
  rnc: null,
  phone: null,
  email: null,
  whatsapp_number: "18090000000",
  address: null,
  directions: null,
  map_url: null,
  store_photos: [],
  social_links: {},
  currency_code: "DOP",
  currency_symbol: "RD$",
  timezone: "America/Santo_Domingo",
  wholesale_min_qty: 6,
  tax_rate: 18,
  prices_include_tax: true,
  ticket_width: 80,
  ticket_footer: "Gracias por su compra. The Art of Presence.",
  wholesale_public: false,
  manual_override: "auto",
  allow_scheduled_orders: false,
  pickup_enabled: true,
  delivery_enabled: true,
  shipping_zones: [],
  free_shipping_over: null,
  payment_methods: [],
  bank_accounts: [],
  announcement: null,
  hero_title: null,
  hero_subtitle: null,
  policy_returns: null,
  policy_warranty: null,
  policy_privacy: null,
  policy_terms: null,
};

const SOCIAL_KEYS: SocialKey[] = ["instagram", "facebook", "tiktok", "youtube", "x", "whatsapp", "website"];

export function normalizeSettings(row: Tables<"store_settings"> | null): StoreSettings {
  if (!row) return DEFAULT_SETTINGS;
  const social: StoreSettings["social_links"] = {};
  if (isObj(row.social_links)) {
    for (const key of SOCIAL_KEYS) {
      const v = strOrNull(row.social_links[key]);
      if (v) social[key] = v;
    }
  }
  const zones: ShippingZone[] = arr(row.shipping_zones)
    .filter(isObj)
    .map((z) => ({ name: String(z.name ?? ""), cost: Number(z.cost ?? 0) }))
    .filter((z) => z.name && Number.isFinite(z.cost));
  const banks: BankAccount[] = arr(row.bank_accounts)
    .filter(isObj)
    .map((b) => ({
      bank: String(b.bank ?? ""),
      holder: String(b.holder ?? ""),
      number: String(b.number ?? ""),
      type: String(b.type ?? ""),
    }));
  return {
    business_name: row.business_name,
    slogan: row.slogan,
    description: row.description,
    rnc: row.rnc,
    phone: row.phone,
    email: row.email,
    whatsapp_number: row.whatsapp_number,
    address: row.address,
    directions: row.directions,
    map_url: row.map_url,
    store_photos: row.store_photos ?? [],
    social_links: social,
    currency_code: row.currency_code,
    currency_symbol: row.currency_symbol,
    timezone: row.timezone,
    wholesale_min_qty: row.wholesale_min_qty,
    wholesale_public: row.wholesale_public,
    tax_rate: Number(row.tax_rate ?? 18),
    prices_include_tax: row.prices_include_tax ?? true,
    ticket_width: row.ticket_width === 58 ? 58 : 80,
    ticket_footer: strOrNull(row.ticket_footer),
    manual_override: (["auto", "open", "closed"].includes(row.manual_override)
      ? row.manual_override
      : "auto") as StoreSettings["manual_override"],
    allow_scheduled_orders: row.allow_scheduled_orders,
    pickup_enabled: row.pickup_enabled,
    delivery_enabled: row.delivery_enabled,
    shipping_zones: zones,
    free_shipping_over: row.free_shipping_over === null ? null : Number(row.free_shipping_over),
    payment_methods: arr(row.payment_methods).filter((m): m is string => typeof m === "string"),
    bank_accounts: banks,
    announcement: strOrNull(row.announcement),
    hero_title: strOrNull(row.hero_title),
    hero_subtitle: strOrNull(row.hero_subtitle),
    policy_returns: strOrNull(row.policy_returns),
    policy_warranty: strOrNull(row.policy_warranty),
    policy_privacy: strOrNull(row.policy_privacy),
    policy_terms: strOrNull(row.policy_terms),
  };
}

function normalizeVariants(v: Json | null): CatalogVariant[] {
  return arr(v)
    .filter(isObj)
    .map((x) => ({
      id: String(x.id),
      sku: String(x.sku),
      kind: x.kind === "decant" ? ("decant" as const) : ("bottle" as const),
      size_ml: Number(x.size_ml),
      retail_price: Number(x.retail_price),
      compare_at_price: x.compare_at_price == null ? null : Number(x.compare_at_price),
      in_stock: x.in_stock !== false,
      available_units:
        typeof x.available_units === "number" && Number.isSafeInteger(x.available_units) && x.available_units >= 0
          ? x.available_units
          : undefined,
    }));
}

export function normalizeProduct(row: Tables<"catalog_products">): CatalogProduct {
  return {
    id: row.id ?? "",
    slug: row.slug ?? "",
    name: row.name ?? "",
    gender: (row.gender ?? "unisex") as Gender,
    concentration: row.concentration,
    description: row.description,
    notes_top: row.notes_top ?? [],
    notes_heart: row.notes_heart ?? [],
    notes_base: row.notes_base ?? [],
    image_url: row.image_url,
    gallery: row.gallery ?? [],
    featured: Boolean(row.featured),
    sold_count: row.sold_count ?? 0,
    created_at: row.created_at ?? "",
    brand_name: row.brand_name,
    brand_slug: row.brand_slug,
    category_name: row.category_name,
    category_slug: row.category_slug,
    min_price: Number(row.min_price ?? 0),
    has_decants: Boolean(row.has_decants),
    in_stock: row.in_stock !== false,
    variants: normalizeVariants(row.variants),
  };
}

export function normalizeSpecialDays(rows: Tables<"special_days">[]): SpecialDay[] {
  return rows.map((r) => ({
    date: r.date,
    label: r.label,
    closed: r.closed,
    shifts: arr(r.shifts)
      .filter(isObj)
      .map((s) => ({ opens: String(s.opens ?? "00:00"), closes: String(s.closes ?? "00:00") })),
  }));
}

/** Lee los filtros del catálogo desde la URL, descartando valores inválidos. */
export function parseCatalogFilters(sp: Record<string, string | string[] | undefined>): CatalogFilters {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  const num = (k: string) => {
    const v = Number(one(k));
    return Number.isFinite(v) && v >= 0 ? v : undefined;
  };
  const genero = one("genero");
  const orden = one("orden");
  const pagina = Math.max(1, Math.floor(num("pagina") ?? 1));
  return {
    q: one("q")?.slice(0, 80),
    categoria: one("categoria"),
    marca: one("marca"),
    genero: genero === "hombre" || genero === "mujer" || genero === "unisex" ? genero : undefined,
    decants: one("decants") === "1" ? true : undefined,
    disponible: one("disponible") === "1" ? true : undefined,
    min: num("min"),
    max: num("max"),
    orden: orden && orden in SORT_OPTIONS ? (orden as SortKey) : "novedad",
    pagina,
  };
}

/** Escapa comodines de LIKE. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
