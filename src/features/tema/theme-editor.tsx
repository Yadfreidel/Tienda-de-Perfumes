"use client";

import { useEffect, useState, useTransition } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, Crown, Loader2, ShoppingBag, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { ImageUpload } from "@/components/image-upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { saveTheme } from "@/features/admin/actions";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  BODY_FONTS,
  BUTTON_STYLES,
  COLOR_KEYS,
  COLOR_LABELS,
  contrastIssues,
  fixContrast,
  HEADING_FONTS,
  normalizeTheme,
  PRESETS,
  themeCssVariables,
  themeToCss,
  type ThemeSettings,
} from "./theme";

export function ThemeEditor() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["theme-admin"],
    queryFn: async () => {
      const { data, error } = await getBrowserSupabase().from("theme_settings").select("*").eq("id", 1).single();
      if (error) throw error;
      return normalizeTheme(data);
    },
  });
  if (isLoading) return <Skeleton className="h-[600px] rounded-xl" />;
  if (error || !data) return <p className="text-destructive">No se pudo cargar el tema.</p>;
  return <Inner initial={data} />;
}

function Preview({ theme }: { theme: ThemeSettings }) {
  const vars = themeCssVariables(theme) as React.CSSProperties;
  return (
    <div
      style={vars}
      data-button-style={theme.button_style}
      className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
      aria-label="Vista previa del tema"
    >
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <span className="flex items-center gap-2">
          <Crown className="size-5 text-[var(--primary)]" />
          <span className="tracking-[0.2em] uppercase" style={{ fontFamily: "var(--app-font-heading)" }}>
            Limen 7
          </span>
        </span>
        <ShoppingBag className="size-5" />
      </div>
      <div className="grid gap-3 p-4" style={{ fontFamily: "var(--app-font-body)" }}>
        <p className="text-xl" style={{ fontFamily: "var(--app-font-heading)" }}>
          The Art of Presence.
        </p>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3">
          <p className="text-xs tracking-widest text-[var(--muted-foreground)] uppercase">Marca</p>
          <p style={{ fontFamily: "var(--app-font-heading)" }}>Noche de Plata</p>
          <p className="text-sm text-[var(--muted-foreground)]">100 ml · EDP</p>
          <p className="mt-1 font-semibold">RD$ 6,500</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span
            className={cn(
              "inline-flex h-10 items-center px-4 text-sm font-medium",
              theme.button_style === "outline"
                ? "border border-[var(--primary)] text-[var(--primary)]"
                : "text-[var(--primary-foreground)]",
            )}
            style={{
              background: theme.button_style === "outline" ? "transparent" : "var(--button-bg)",
              borderRadius: "var(--button-radius)",
            }}
          >
            Agregar
          </span>
          <span
            className="inline-flex h-10 items-center bg-[var(--secondary)] px-4 text-sm text-[var(--secondary-foreground)]"
            style={{ borderRadius: "var(--button-radius)" }}
          >
            Secundario
          </span>
        </div>
        <div className="flex gap-2 text-xs">
          <span
            className="rounded px-2 py-1"
            style={{ background: "color-mix(in srgb, var(--success) 15%, transparent)", color: "var(--success)" }}
          >
            Abierto
          </span>
          <span
            className="rounded px-2 py-1"
            style={{
              background: "color-mix(in srgb, var(--destructive) 15%, transparent)",
              color: "var(--destructive)",
            }}
          >
            Cerrado
          </span>
        </div>
      </div>
    </div>
  );
}

function Inner({ initial }: { initial: ThemeSettings }) {
  const [theme, setTheme] = useState<ThemeSettings>(initial);
  const [previewAll, setPreviewAll] = useState(false);
  const [pending, start] = useTransition();
  const issues = contrastIssues(theme.colors);
  const set = <K extends keyof ThemeSettings>(k: K, v: ThemeSettings[K]) => setTheme((t) => ({ ...t, [k]: v }));

  // Vista previa en toda la app (sin guardar): sobrescribe las variables CSS.
  useEffect(() => {
    if (!previewAll) return;
    const el = document.createElement("style");
    el.id = "theme-preview";
    el.textContent = themeToCss(theme, ":root");
    document.head.appendChild(el);
    const prevStyle = document.documentElement.dataset.buttonStyle;
    document.documentElement.dataset.buttonStyle = theme.button_style;
    return () => {
      el.remove();
      if (prevStyle) document.documentElement.dataset.buttonStyle = prevStyle;
    };
  }, [previewAll, theme]);

  function applyPreset(key: string) {
    const p = PRESETS[key];
    setTheme((t) => ({
      ...t,
      preset: key,
      mode: p.mode,
      colors: { ...p.colors },
      button_gradient: p.gradient ?? null,
    }));
  }

  function save() {
    start(async () => {
      const r = await saveTheme(theme);
      if (r.ok) {
        toast.success("Tema publicado en toda la tienda");
        setPreviewAll(false);
        window.location.reload();
      } else toast.error(r.error);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <h2 className="font-heading text-lg">Logo e imágenes</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <ImageUpload
              label="Logo (fondo oscuro)"
              folder="brand"
              value={theme.logo_url}
              onChange={(u) => set("logo_url", u)}
              round
              maxSide={512}
            />
            <ImageUpload
              label="Logo (fondo claro)"
              folder="brand"
              value={theme.logo_dark_url}
              onChange={(u) => set("logo_dark_url", u)}
              round
              maxSide={512}
            />
            <ImageUpload
              label="Favicon (ícono de pestaña)"
              folder="brand"
              value={theme.favicon_url}
              onChange={(u) => set("favicon_url", u)}
              accept="image/png,image/x-icon,image/svg+xml,image/webp"
              maxSide={256}
            />
            <ImageUpload
              label="Imagen de portada"
              folder="brand"
              value={theme.hero_image_url}
              onChange={(u) => set("hero_image_url", u)}
            />
          </div>
          <p className="text-xs text-muted-foreground">El logo también se usa como ícono de la app instalable (PWA).</p>
        </section>

        <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <h2 className="font-heading text-lg">Temas prediseñados</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Object.entries(PRESETS).map(([key, p]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                aria-pressed={theme.preset === key}
                className={cn(
                  "flex min-h-14 items-center gap-3 rounded-lg border p-2 text-left text-sm hover:border-primary/60",
                  theme.preset === key && "border-primary ring-1 ring-primary",
                )}
              >
                <span className="flex shrink-0 overflow-hidden rounded-md border">
                  {[p.colors.background, p.colors.primary, p.colors.foreground].map((c) => (
                    <span key={c} className="size-6" style={{ background: c }} />
                  ))}
                </span>
                {p.name}
                {theme.preset === key && <Check className="ml-auto size-4" />}
              </button>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-lg">Colores</h2>
            <Select value={theme.mode} onValueChange={(v) => set("mode", v as ThemeSettings["mode"])}>
              <SelectTrigger className="h-11 w-36" aria-label="Modo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="dark">Modo oscuro</SelectItem>
                <SelectItem value="light">Modo claro</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {COLOR_KEYS.map((k) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <input
                  type="color"
                  value={theme.colors[k]}
                  onChange={(e) =>
                    setTheme((t) => ({ ...t, preset: "personalizado", colors: { ...t.colors, [k]: e.target.value } }))
                  }
                  className="size-11 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
                  aria-label={COLOR_LABELS[k]}
                />
                <span className="min-w-0 flex-1 truncate">{COLOR_LABELS[k]}</span>
                <Input
                  value={theme.colors[k]}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    if (/^#[0-9a-fA-F]{0,6}$/.test(v))
                      setTheme((t) => ({ ...t, preset: "personalizado", colors: { ...t.colors, [k]: v } }));
                  }}
                  className="h-11 w-24 font-mono text-xs"
                  aria-label={`${COLOR_LABELS[k]} (hex)`}
                />
              </label>
            ))}
          </div>
          {issues.length > 0 ? (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
            >
              <p className="flex items-center gap-2 font-medium text-warning">
                <AlertTriangle className="size-4" /> Poco contraste: el texto podría no leerse bien
              </p>
              <ul className="list-disc pl-5 text-xs">
                {issues.map((i) => (
                  <li key={i.label}>
                    {i.label}: {i.ratio.toFixed(1)}:1 (mínimo 4.5:1)
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-fit gap-2"
                onClick={() => set("colors", fixContrast(theme.colors))}
              >
                <Wand2 className="size-4" /> Corregir automáticamente
              </Button>
              <p className="text-xs text-muted-foreground">Al publicar se corrige solo si no lo haces tú.</p>
            </div>
          ) : (
            <p className="flex items-center gap-2 text-sm text-success">
              <Check className="size-4" /> Todos los textos son legibles.
            </p>
          )}
        </section>

        <section className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
          <h2 className="font-heading text-lg sm:col-span-2">Botones y tipografía</h2>
          <div className="grid gap-2">
            <Label>Estilo de botones</Label>
            <Select
              value={theme.button_style}
              onValueChange={(v) => set("button_style", v as ThemeSettings["button_style"])}
            >
              <SelectTrigger className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(BUTTON_STYLES).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="flex min-h-11 items-center justify-between gap-2 self-end text-sm">
            Botón principal con degradado
            <Switch
              checked={theme.button_gradient !== null}
              onCheckedChange={(v) =>
                set(
                  "button_gradient",
                  v ? { from: theme.colors.foreground, to: theme.colors.primary, angle: 135 } : null,
                )
              }
            />
          </label>
          {theme.button_gradient && (
            <div className="flex flex-wrap items-end gap-3 sm:col-span-2">
              {(["from", "to"] as const).map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <input
                    type="color"
                    value={theme.button_gradient![k]}
                    onChange={(e) => set("button_gradient", { ...theme.button_gradient!, [k]: e.target.value })}
                    className="size-11 cursor-pointer rounded-md border bg-transparent p-0.5"
                    aria-label={k === "from" ? "Color inicial" : "Color final"}
                  />
                  {k === "from" ? "Desde" : "Hasta"}
                </label>
              ))}
              <label className="grid gap-1 text-sm">
                Ángulo
                <Input
                  type="number"
                  min={0}
                  max={360}
                  className="h-11 w-24"
                  value={theme.button_gradient.angle}
                  onChange={(e) =>
                    set("button_gradient", {
                      ...theme.button_gradient!,
                      angle: Math.min(360, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                />
              </label>
            </div>
          )}
          <div className="grid gap-2">
            <Label>Tipografía de títulos</Label>
            <Select
              value={theme.font_heading}
              onValueChange={(v) => set("font_heading", v as ThemeSettings["font_heading"])}
            >
              <SelectTrigger className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(HEADING_FONTS).map(([k, v]) => (
                  <SelectItem key={k} value={k} style={{ fontFamily: `var(--font-${k})` }}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Tipografía de texto</Label>
            <Select value={theme.font_body} onValueChange={(v) => set("font_body", v as ThemeSettings["font_body"])}>
              <SelectTrigger className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(BODY_FONTS).map(([k, v]) => (
                  <SelectItem key={k} value={k} style={{ fontFamily: `var(--font-${k})` }}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </section>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
        <h2 className="font-heading text-lg">Vista previa</h2>
        <Preview theme={theme} />
        <label className="flex min-h-11 items-center justify-between gap-2 rounded-lg border p-3 text-sm">
          Probar en todo el panel (sin publicar)
          <Switch checked={previewAll} onCheckedChange={setPreviewAll} />
        </label>
        <Button size="lg" className="min-h-12" onClick={save} disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />} Publicar tema
        </Button>
        <Button
          variant="ghost"
          className="min-h-11"
          onClick={() => {
            setTheme(initial);
            setPreviewAll(false);
          }}
        >
          Descartar cambios
        </Button>
      </aside>
    </div>
  );
}
