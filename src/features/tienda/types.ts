/** Tipos de la tienda pública (independientes del formato de la base). */
import type { ManualOverride, SpecialDay, WeeklyShift } from "@/features/horario/store-status";

export type Gender = "hombre" | "mujer" | "unisex";

export type CatalogVariant = {
  id: string;
  sku: string;
  kind: "bottle" | "decant";
  size_ml: number;
  retail_price: number;
  compare_at_price: number | null;
  /** Hay existencia para vender al menos una unidad. */
  in_stock: boolean;
  /** Unidades vendibles informadas por la vista del catálogo. */
  available_units?: number;
};

export type CatalogProduct = {
  id: string;
  slug: string;
  name: string;
  gender: Gender;
  concentration: string | null;
  description: string | null;
  notes_top: string[];
  notes_heart: string[];
  notes_base: string[];
  image_url: string | null;
  gallery: string[];
  featured: boolean;
  sold_count: number;
  created_at: string;
  brand_name: string | null;
  brand_slug: string | null;
  category_name: string | null;
  category_slug: string | null;
  min_price: number;
  has_decants: boolean;
  in_stock: boolean;
  variants: CatalogVariant[];
};

export type ShippingZone = { name: string; cost: number };
export type BankAccount = { bank: string; holder: string; number: string; type: string };
export type SocialKey = "instagram" | "facebook" | "tiktok" | "youtube" | "x" | "whatsapp" | "website";

export type StoreSettings = {
  business_name: string;
  slogan: string | null;
  description: string | null;
  rnc: string | null;
  phone: string | null;
  email: string | null;
  whatsapp_number: string;
  address: string | null;
  directions: string | null;
  map_url: string | null;
  store_photos: string[];
  social_links: Partial<Record<SocialKey, string>>;
  currency_code: string;
  currency_symbol: string;
  timezone: string;
  wholesale_min_qty: number;
  wholesale_public: boolean;
  tax_rate: number;
  prices_include_tax: boolean;
  ticket_width: 58 | 80;
  ticket_footer: string | null;
  manual_override: ManualOverride;
  allow_scheduled_orders: boolean;
  pickup_enabled: boolean;
  delivery_enabled: boolean;
  shipping_zones: ShippingZone[];
  free_shipping_over: number | null;
  payment_methods: string[];
  bank_accounts: BankAccount[];
  announcement: string | null;
  hero_title: string | null;
  hero_subtitle: string | null;
  policy_returns: string | null;
  policy_warranty: string | null;
  policy_privacy: string | null;
  policy_terms: string | null;
};

export type HoursData = {
  weekly: WeeklyShift[];
  specialDays: SpecialDay[];
  override: ManualOverride;
  timeZone: string;
};

export type Brand = { id: string; name: string; slug: string };
export type Category = { id: string; name: string; slug: string };

export const GENDER_LABELS: Record<Gender, string> = {
  hombre: "Hombre",
  mujer: "Mujer",
  unisex: "Unisex",
};

export const SORT_OPTIONS = {
  novedad: "Novedades",
  vendidos: "Más vendidos",
  "precio-asc": "Precio: menor a mayor",
  "precio-desc": "Precio: mayor a menor",
} as const;

export type SortKey = keyof typeof SORT_OPTIONS;

export type CatalogFilters = {
  q?: string;
  categoria?: string;
  marca?: string;
  genero?: Gender;
  decants?: boolean;
  disponible?: boolean;
  min?: number;
  max?: number;
  orden: SortKey;
  pagina: number;
};

export const PAGE_SIZE = 24;
