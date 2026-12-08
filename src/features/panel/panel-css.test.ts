import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** El panel debe seguir el tema de Admin → Marca y colores. */
describe("estilos del panel", () => {
  const css = readFileSync(join(__dirname, "panel.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("no tiene colores fijos", () => {
    expect(css.match(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|(?<![\w-])(white|black)(?![\w-])/gi) ?? []).toEqual([]);
  });

  it("no reemplaza las variables del tema", () => {
    expect(css).not.toMatch(/--[\w-]+\s*:/);
    expect(css).not.toMatch(/color-scheme/);
  });
});

describe("componentes del panel", () => {
  it("no fijan colores de un tema concreto", () => {
    for (const file of ["dashboard.tsx", "panel-nav.tsx"]) {
      const src = readFileSync(join(__dirname, file), "utf8");
      expect(src, file).not.toMatch(/PRESETS|#[0-9a-f]{6}\b/i);
    }
  });
});
