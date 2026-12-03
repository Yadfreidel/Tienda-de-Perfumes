/**
 * Sistema de temas: preajustes, validación, contraste (WCAG) y conversión a
 * variables CSS. Los colores viven en la tabla theme_settings.
 */
import { z } from "zod";

const HEX = /^#[0-9a-fA-F]{6}$/;
const hex = z.string().regex(HEX, "Color inválido (use #rrggbb)");

export const COLOR_KEYS = [
  "background",
  "foreground",
  "card",
  "primary",
  "primaryForeground",
  "secondary",
  "secondaryForeground",
  "muted",
  "mutedForeground",
  "accent",
  "border",
  "destructive",
  "success",
  "warning",
] as const;

export type ColorKey = (typeof COLOR_KEYS)[number];
export type ThemeColors = Record<ColorKey, string>;

export const COLOR_LABELS: Record<ColorKey, string> = {
  background: "Fondo",
  foreground: "Texto",
  card: "Tarjetas",
  primary: "Principal (botones)",
  primaryForeground: "Texto sobre principal",
  secondary: "Secundario",
  secondaryForeground: "Texto sobre secundario",
  muted: "Superficie suave",
  mutedForeground: "Texto suave",
  accent: "Resaltado (hover)",
  border: "Bordes",
  destructive: "Error / peligro",
  success: "Éxito",
  warning: "Advertencia",
};

export const themeColorsSchema = z.object(
  Object.fromEntries(COLOR_KEYS.map((k) => [k, hex])) as Record<ColorKey, typeof hex>,
);

export const HEADING_FONTS = {
  cinzel: "Cinzel",
  cormorant: "Cormorant Garamond",
  playfair: "Playfair Display",
} as const;

export const BODY_FONTS = {
  inter: "Inter",
  montserrat: "Montserrat",
} as const;

export const BUTTON_STYLES = {
  rounded: "Redondeados",
  square: "Cuadrados",
  pill: "Píldora",
  outline: "Con borde",
} as const;

export const gradientSchema = z.object({
  from: hex,
  to: hex,
  angle: z.number().int().min(0).max(360),
});

export const themeSettingsSchema = z.object({
  preset: z.string().min(1).max(40),
  mode: z.enum(["dark", "light"]),
  colors: themeColorsSchema,
  button_gradient: gradientSchema.nullable(),
  button_style: z.enum(["rounded", "square", "pill", "outline"]),
  font_heading: z.enum(Object.keys(HEADING_FONTS) as [keyof typeof HEADING_FONTS]),
  font_body: z.enum(Object.keys(BODY_FONTS) as [keyof typeof BODY_FONTS]),
});

export type ThemeSettingsInput = z.infer<typeof themeSettingsSchema>;

export type ThemeSettings = ThemeSettingsInput & {
  logo_url: string | null;
  logo_dark_url: string | null;
  favicon_url: string | null;
  hero_image_url: string | null;
};

type Preset = {
  name: string;
  mode: "dark" | "light";
  colors: ThemeColors;
  gradient?: ThemeSettingsInput["button_gradient"];
};

export const PRESETS: Record<string, Preset> = {
  "negro-plata": {
    name: "Negro y Plata",
    mode: "dark",
    colors: {
      background: "#0a0a0b",
      foreground: "#ececee",
      card: "#141416",
      primary: "#c9ccd1",
      primaryForeground: "#0a0a0b",
      secondary: "#232327",
      secondaryForeground: "#ececee",
      muted: "#1c1c1f",
      mutedForeground: "#a1a1aa",
      accent: "#26262b",
      border: "#2e2e33",
      destructive: "#ef4444",
      success: "#22c55e",
      warning: "#f59e0b",
    },
    gradient: { from: "#f4f5f7", to: "#8e9299", angle: 135 },
  },
  dorado: {
    name: "Negro y Dorado",
    mode: "dark",
    colors: {
      background: "#0b0a08",
      foreground: "#f3eee2",
      card: "#15130f",
      primary: "#d4af37",
      primaryForeground: "#0b0a08",
      secondary: "#26221a",
      secondaryForeground: "#f3eee2",
      muted: "#1c1915",
      mutedForeground: "#b5ab95",
      accent: "#2a261d",
      border: "#3a3326",
      destructive: "#ef4444",
      success: "#22c55e",
      warning: "#f59e0b",
    },
    gradient: { from: "#f6e27a", to: "#b8860b", angle: 135 },
  },
  rosa: {
    name: "Rosa",
    mode: "light",
    colors: {
      background: "#fff7f9",
      foreground: "#2b1a20",
      card: "#ffffff",
      primary: "#b03a5b",
      primaryForeground: "#ffffff",
      secondary: "#f8dfe6",
      secondaryForeground: "#2b1a20",
      muted: "#fbeef2",
      mutedForeground: "#6e4f59",
      accent: "#f6e3e9",
      border: "#efd3db",
      destructive: "#c81e1e",
      success: "#15803d",
      warning: "#b45309",
    },
  },
  "azul-marino": {
    name: "Azul marino",
    mode: "dark",
    colors: {
      background: "#0a1224",
      foreground: "#e8edf7",
      card: "#111b33",
      primary: "#c7d2e8",
      primaryForeground: "#0a1224",
      secondary: "#1b2744",
      secondaryForeground: "#e8edf7",
      muted: "#141f3a",
      mutedForeground: "#9fb0d0",
      accent: "#1d2a4a",
      border: "#263457",
      destructive: "#f87171",
      success: "#4ade80",
      warning: "#fbbf24",
    },
  },
  "verde-esmeralda": {
    name: "Verde esmeralda",
    mode: "dark",
    colors: {
      background: "#06130f",
      foreground: "#e6f2ed",
      card: "#0c1f18",
      primary: "#4fd1a1",
      primaryForeground: "#06130f",
      secondary: "#143027",
      secondaryForeground: "#e6f2ed",
      muted: "#0f251d",
      mutedForeground: "#9cc2b3",
      accent: "#163429",
      border: "#1f4236",
      destructive: "#f87171",
      success: "#4ade80",
      warning: "#fbbf24",
    },
  },
  "blanco-perla": {
    name: "Blanco perla",
    mode: "light",
    colors: {
      background: "#faf9f7",
      foreground: "#17171a",
      card: "#ffffff",
      primary: "#17171a",
      primaryForeground: "#faf9f7",
      secondary: "#eeece8",
      secondaryForeground: "#17171a",
      muted: "#f1efeb",
      mutedForeground: "#5f5d58",
      accent: "#ebe8e3",
      border: "#dedad3",
      destructive: "#c81e1e",
      success: "#15803d",
      warning: "#b45309",
    },
  },
};

export const DEFAULT_THEME: ThemeSettings = {
  preset: "negro-plata",
  mode: "dark",
  colors: PRESETS["negro-plata"].colors,
  button_gradient: null,
  button_style: "rounded",
  font_heading: "cinzel",
  font_body: "inter",
  logo_url: null,
  logo_dark_url: null,
  favicon_url: null,
  hero_image_url: null,
};

/** Lee un tema de la base y completa lo que falte con el tema por defecto. */
export function normalizeTheme(raw: Partial<Record<keyof ThemeSettings, unknown>> | null | undefined): ThemeSettings {
  if (!raw) return DEFAULT_THEME;
  const colors = { ...DEFAULT_THEME.colors };
  const rawColors = (raw.colors ?? {}) as Record<string, unknown>;
  for (const key of COLOR_KEYS) {
    const v = rawColors[key];
    if (typeof v === "string" && HEX.test(v)) colors[key] = v.toLowerCase();
  }
  const parsedGradient = gradientSchema.safeParse(raw.button_gradient);
  const str = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null);
  return {
    preset: str(raw.preset) ?? DEFAULT_THEME.preset,
    mode: raw.mode === "light" ? "light" : "dark",
    colors,
    button_gradient: parsedGradient.success ? parsedGradient.data : null,
    button_style: (Object.keys(BUTTON_STYLES) as string[]).includes(raw.button_style as string)
      ? (raw.button_style as ThemeSettings["button_style"])
      : DEFAULT_THEME.button_style,
    font_heading: (Object.keys(HEADING_FONTS) as string[]).includes(raw.font_heading as string)
      ? (raw.font_heading as ThemeSettings["font_heading"])
      : DEFAULT_THEME.font_heading,
    font_body: (Object.keys(BODY_FONTS) as string[]).includes(raw.font_body as string)
      ? (raw.font_body as ThemeSettings["font_body"])
      : DEFAULT_THEME.font_body,
    logo_url: str(raw.logo_url),
    logo_dark_url: str(raw.logo_dark_url),
    favicon_url: str(raw.favicon_url),
    hero_image_url: str(raw.hero_image_url),
  };
}

// Contraste (WCAG 2.x) ---------------------------------------------------------

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hexColor: string): number {
  const n = parseInt(hexColor.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Negro o blanco, el que más contraste tenga sobre el fondo dado. */
export function readableTextOn(background: string): string {
  return contrastRatio(background, "#000000") >= contrastRatio(background, "#ffffff") ? "#000000" : "#ffffff";
}

export const MIN_CONTRAST = 4.5;

const CONTRAST_PAIRS: { text: ColorKey; bg: ColorKey; label: string }[] = [
  { text: "foreground", bg: "background", label: "Texto sobre el fondo" },
  { text: "foreground", bg: "card", label: "Texto sobre tarjetas" },
  { text: "mutedForeground", bg: "background", label: "Texto suave sobre el fondo" },
  { text: "primaryForeground", bg: "primary", label: "Texto de los botones principales" },
  { text: "secondaryForeground", bg: "secondary", label: "Texto de los botones secundarios" },
];

export type ContrastIssue = { label: string; text: ColorKey; bg: ColorKey; ratio: number };

export function contrastIssues(colors: ThemeColors): ContrastIssue[] {
  return CONTRAST_PAIRS.map((p) => ({ ...p, ratio: contrastRatio(colors[p.text], colors[p.bg]) })).filter(
    (p) => p.ratio < MIN_CONTRAST,
  );
}

/** Corrige automáticamente los textos con poco contraste (negro o blanco). */
export function fixContrast(colors: ThemeColors): ThemeColors {
  const fixed = { ...colors };
  for (const issue of contrastIssues(colors)) {
    fixed[issue.text] = readableTextOn(colors[issue.bg]);
  }
  return fixed;
}

// Variables CSS ------------------------------------------------------------

const RADIUS: Record<ThemeSettings["button_style"], string> = {
  rounded: "0.625rem",
  square: "0.125rem",
  pill: "9999px",
  outline: "0.625rem",
};

export function themeCssVariables(theme: ThemeSettings): Record<string, string> {
  const c = theme.colors;
  const gradient = theme.button_gradient
    ? `linear-gradient(${theme.button_gradient.angle}deg, ${theme.button_gradient.from}, ${theme.button_gradient.to})`
    : c.primary;
  return {
    "--background": c.background,
    "--foreground": c.foreground,
    "--card": c.card,
    "--card-foreground": c.foreground,
    "--popover": c.card,
    "--popover-foreground": c.foreground,
    "--primary": c.primary,
    "--primary-foreground": c.primaryForeground,
    "--secondary": c.secondary,
    "--secondary-foreground": c.secondaryForeground,
    "--muted": c.muted,
    "--muted-foreground": c.mutedForeground,
    "--accent": c.accent,
    "--accent-foreground": c.foreground,
    "--border": c.border,
    "--input": c.border,
    "--ring": c.primary,
    "--destructive": c.destructive,
    "--success": c.success,
    "--warning": c.warning,
    "--button-bg": gradient,
    "--button-radius":
      theme.button_style === "square" ? RADIUS.square : theme.button_style === "pill" ? RADIUS.pill : RADIUS.rounded,
    "--radius": theme.button_style === "square" ? RADIUS.square : RADIUS.rounded,
    "--app-font-heading": `var(--font-${theme.font_heading})`,
    "--app-font-body": `var(--font-${theme.font_body})`,
  };
}

/** Bloque CSS listo para insertar en <style>. */
export function themeToCss(theme: ThemeSettings, selector = ":root"): string {
  const vars = Object.entries(themeCssVariables(theme))
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
  return `${selector}{${vars};color-scheme:${theme.mode}}`;
}
