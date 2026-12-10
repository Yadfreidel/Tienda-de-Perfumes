import { describe, expect, it } from "vitest";
import { parseWallTime, validDestination, validExternalDestination } from "./model";

describe("programación de anuncios", () => {
  it("interpreta la hora como hora de la tienda", () => {
    expect(parseWallTime("2026-12-10T12:30", "America/Santo_Domingo")).toBe("2026-12-10T16:30:00.000Z");
  });

  it("rechaza fechas normalizadas y horas inexistentes", () => {
    expect(parseWallTime("2026-02-30T12:00", "America/Santo_Domingo")).toBeNull();
    expect(parseWallTime("2026-12-10T24:00", "America/Santo_Domingo")).toBeNull();
    expect(parseWallTime("2026-03-08T02:30", "America/New_York")).toBeNull();
  });
});

describe("destinos de anuncios", () => {
  it("exige HTTPS absoluto para un anuncio externo", () => {
    expect(validExternalDestination("https://instagram.com/limen7")).toBe(true);
    expect(validExternalDestination("/catalogo")).toBe(false);
    expect(validExternalDestination("http://example.com/oferta")).toBe(false);
  });
  it.each(["/catalogo?q=ámbar", "/producto/perfume?presentacion=abc", "https://example.com/oferta"])(
    "acepta %s",
    (value) => expect(validDestination(value)).toBe(true),
  );

  it.each([
    "//example.com",
    "/\\example.com",
    "javascript:alert(1)",
    "https://user@example.com",
    "https:/example.com",
    "/\ncatalogo",
  ])("rechaza %s", (value) => expect(validDestination(value)).toBe(false));
});
