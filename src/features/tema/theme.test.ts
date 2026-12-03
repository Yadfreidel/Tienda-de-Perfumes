import { describe, expect, it } from "vitest";
import {
  contrastIssues,
  contrastRatio,
  DEFAULT_THEME,
  fixContrast,
  normalizeTheme,
  PRESETS,
  themeToCss,
} from "./theme";

describe("contraste", () => {
  it("negro sobre blanco es 21:1", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
  });

  it.each(Object.entries(PRESETS))("el preajuste %s es legible", (_key, preset) => {
    expect(contrastIssues(preset.colors)).toEqual([]);
  });

  it("detecta y corrige texto ilegible", () => {
    const bad = { ...PRESETS["negro-plata"].colors, primary: "#ffffff", primaryForeground: "#eeeeee" };
    expect(contrastIssues(bad).map((i) => i.text)).toContain("primaryForeground");
    const fixed = fixContrast(bad);
    expect(fixed.primaryForeground).toBe("#000000");
    expect(contrastIssues(fixed)).toEqual([]);
  });
});

describe("normalizeTheme", () => {
  it("sin datos usa Negro y Plata", () => {
    expect(normalizeTheme(null)).toEqual(DEFAULT_THEME);
  });

  it("descarta colores inválidos y valores desconocidos", () => {
    const t = normalizeTheme({
      colors: { background: "red", primary: "#AABBCC" },
      button_style: "raro",
      font_heading: "comic",
      mode: "light",
    });
    expect(t.colors.background).toBe(DEFAULT_THEME.colors.background);
    expect(t.colors.primary).toBe("#aabbcc");
    expect(t.button_style).toBe("rounded");
    expect(t.font_heading).toBe("cinzel");
    expect(t.mode).toBe("light");
  });
});

describe("themeToCss", () => {
  it("genera variables CSS con degradado opcional", () => {
    const css = themeToCss({
      ...DEFAULT_THEME,
      button_gradient: { from: "#ffffff", to: "#000000", angle: 90 },
      button_style: "pill",
    });
    expect(css).toContain("--background:#0a0a0b");
    expect(css).toContain("--button-bg:linear-gradient(90deg, #ffffff, #000000)");
    expect(css).toContain("--button-radius:9999px");
    expect(css).toContain("color-scheme:dark");
  });
});
