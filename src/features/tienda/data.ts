import "server-only";

/**
 * Lecturas públicas con caché ('use cache'). No usan cookies, así que entran
 * en el contenido estático de la página. El panel invalida estas etiquetas al
 * guardar cambios (ver src/features/tienda/cache-tags.ts).
 */
import { cacheLife, cacheTag } from "next/cache";
import { isSupabaseConfigured, warnNotConfigured } from "@/lib/env";
import { getPublicSupabase } from "@/lib/supabase/server";
import { DEFAULT_THEME, normalizeTheme, type ThemeSettings } from "@/features/tema/theme";
import { TAGS } from "./cache-tags";
import { DEFAULT_SETTINGS, escapeLike, normalizeProduct, normalizeSettings, normalizeSpecialDays } from "./normalize";
import {
  PAGE_SIZE,
  type Brand,
  type CatalogFilters,
  type CatalogProduct,
  type Category,
  type HoursData,
  type StoreSettings,
} from "./types";

function fail(context: string, message: string): never {
  throw new Error(`No se pudo cargar ${context}: ${message}`);
}

export async function getStoreSettings(): Promise<StoreSettings> {
  "use cache";
  cacheTag(TAGS.settings);
  cacheLife("hours");
  if (!isSupabaseConfigured) {
    warnNotConfigured("configuración");
    return DEFAULT_SETTINGS;
  }
  const { data, error } = await getPublicSupabase().from("store_settings").select("*").eq("id", 1).maybeSingle();
  if (error) fail("la configuración", error.message);
  return normalizeSettings(data);
}

export async function getTheme(): Promise<ThemeSettings> {
  "use cache";
  cacheTag(TAGS.theme);
  cacheLife("hours");
  if (!isSupabaseConfigured) return DEFAULT_THEME;
  const { data, error } = await getPublicSupabase().from("theme_settings").select("*").eq("id", 1).maybeSingle();
  if (error) fail("el tema", error.message);
  return normalizeTheme(data);
}

export async function getHours(): Promise<HoursData> {
  "use cache";
  cacheTag(TAGS.hours, TAGS.settings);
  cacheLife("hours");
  const settings = await getStoreSettings();
  if (!isSupabaseConfigured) {
    return { weekly: [], specialDays: [], override: "auto", timeZone: settings.timezone };
  }
  const supabase = getPublicSupabase();
  const today = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
  const [weekly, special] = await Promise.all([
    supabase.from("business_hours").select("weekday, opens_at, closes_at").order("weekday").order("opens_at"),
    supabase.from("special_days").select("*").gte("date", today).order("date").limit(60),
  ]);
  if (weekly.error) fail("el horario", weekly.error.message);
  if (special.error) fail("los días especiales", special.error.message);
  return {
    weekly: weekly.data,
    specialDays: normalizeSpecialDays(special.data),
    override: settings.manual_override,
    timeZone: settings.timezone,
  };
}

export async function getCategories(): Promise<Category[]> {
  "use cache";
  cacheTag(TAGS.catalog);
  cacheLife("hours");
  if (!isSupabaseConfigured) return [];
  const { data, error } = await getPublicSupabase()
    .from("categories")
    .select("id, name, slug")
    .eq("active", true)
    .order("sort_order")
    .order("name");
  if (error) fail("las categorías", error.message);
  return data;
}

export async function getBrands(): Promise<Brand[]> {
  "use cache";
  cacheTag(TAGS.catalog);
  cacheLife("hours");
  if (!isSupabaseConfigured) return [];
  const { data, error } = await getPublicSupabase()
    .from("brands")
    .select("id, name, slug")
    .eq("active", true)
    .order("name");
  if (error) fail("las marcas", error.message);
  return data;
}

export type CatalogPage = { products: CatalogProduct[]; total: number; page: number; pages: number };

export async function getCatalog(filters: CatalogFilters): Promise<CatalogPage> {
  "use cache";
  cacheTag(TAGS.catalog);
  cacheLife("minutes");
  if (!isSupabaseConfigured) return { products: [], total: 0, page: 1, pages: 1 };

  let query = getPublicSupabase().from("catalog_products").select("*", { count: "exact" });
  if (filters.q) query = query.ilike("search_text", `%${escapeLike(filters.q.toLowerCase())}%`);
  if (filters.categoria) query = query.eq("category_slug", filters.categoria);
  if (filters.marca) query = query.eq("brand_slug", filters.marca);
  if (filters.genero) query = query.eq("gender", filters.genero);
  if (filters.decants) query = query.eq("has_decants", true);
  if (filters.disponible) query = query.eq("in_stock", true);
  if (filters.min !== undefined) query = query.gte("min_price", filters.min);
  if (filters.max !== undefined) query = query.lte("min_price", filters.max);

  // Lo disponible primero; lo agotado sigue visible al final.
  query = query.order("in_stock", { ascending: false });
  switch (filters.orden) {
    case "precio-asc":
      query = query.order("min_price", { ascending: true });
      break;
    case "precio-desc":
      query = query.order("min_price", { ascending: false });
      break;
    case "vendidos":
      query = query.order("sold_count", { ascending: false });
      break;
    default:
      query = query.order("created_at", { ascending: false });
  }
  query = query.order("name");

  const from = (filters.pagina - 1) * PAGE_SIZE;
  const { data, error, count } = await query.range(from, from + PAGE_SIZE - 1);
  if (error) fail("el catálogo", error.message);
  const total = count ?? 0;
  return {
    products: data.map(normalizeProduct),
    total,
    page: filters.pagina,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export async function getFeaturedProducts(limit = 8): Promise<CatalogProduct[]> {
  "use cache";
  cacheTag(TAGS.catalog);
  cacheLife("hours");
  if (!isSupabaseConfigured) return [];
  const { data, error } = await getPublicSupabase()
    .from("catalog_products")
    .select("*")
    .eq("featured", true)
    .order("sold_count", { ascending: false })
    .limit(limit);
  if (error) fail("los destacados", error.message);
  return data.map(normalizeProduct);
}

export async function getBestSellers(limit = 8): Promise<CatalogProduct[]> {
  "use cache";
  cacheTag(TAGS.catalog);
  cacheLife("hours");
  if (!isSupabaseConfigured) return [];
  const { data, error } = await getPublicSupabase()
    .from("catalog_products")
    .select("*")
    .order("sold_count", { ascending: false })
    .limit(limit);
  if (error) fail("los más vendidos", error.message);
  return data.map(normalizeProduct);
}

export async function getProductBySlug(slug: string): Promise<CatalogProduct | null> {
  "use cache";
  cacheTag(TAGS.catalog);
  cacheLife("hours");
  if (!isSupabaseConfigured) return null;
  const { data, error } = await getPublicSupabase().from("catalog_products").select("*").eq("slug", slug).maybeSingle();
  if (error) fail("el producto", error.message);
  return data ? normalizeProduct(data) : null;
}

export async function getRelatedProducts(product: CatalogProduct, limit = 4): Promise<CatalogProduct[]> {
  "use cache";
  cacheTag(TAGS.catalog);
  cacheLife("hours");
  if (!isSupabaseConfigured) return [];
  let query = getPublicSupabase().from("catalog_products").select("*").neq("id", product.id);
  if (product.category_slug) query = query.eq("category_slug", product.category_slug);
  const { data, error } = await query.order("sold_count", { ascending: false }).limit(limit);
  if (error) fail("los relacionados", error.message);
  return data.map(normalizeProduct);
}

export async function getAllProductSlugs(): Promise<string[]> {
  "use cache";
  cacheTag(TAGS.catalog);
  cacheLife("hours");
  if (!isSupabaseConfigured) return [];
  const { data, error } = await getPublicSupabase().from("catalog_products").select("slug").limit(1000);
  if (error) fail("los productos", error.message);
  return data.map((d) => d.slug).filter((s): s is string => Boolean(s));
}
