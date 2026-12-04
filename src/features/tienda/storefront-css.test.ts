import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * El diseño de la tienda debe seguir el tema del panel (Admin → Marca y colores).
 * Se permiten colores solo dentro de mask-image, donde únicamente cuenta la transparencia.
 */
describe("estilos de la tienda", () => {
  const css = readFileSync(join(__dirname, "storefront.module.css"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.includes("mask-image"))
    .join("\n");

  it("no tiene colores fijos: todo sale de las variables del tema", () => {
    const fixed = css.match(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|(?<![\w-])(white|black)(?![\w-])/gi) ?? [];
    expect(fixed).toEqual([]);
  });

  it("no reemplaza las variables del tema", () => {
    expect(css).not.toMatch(/--(background|foreground|primary|card|muted|border|font-heading)\s*:/);
  });
});
