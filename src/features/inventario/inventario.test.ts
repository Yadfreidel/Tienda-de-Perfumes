import { describe, expect, it } from "vitest";
import {
  emptyRow,
  parseCsv,
  parseDate,
  parseNumber,
  rowsFromTable,
  templateCsv,
  validateRows,
  type ImportRow,
} from "./import-parse";
import { changePct, describeStock, marginPct, previewPurchase, suggestedPrice } from "./math";

describe("previewPurchase (misma fórmula que receive_purchase_order)", () => {
  it("reparte gastos por unidad y convierte la moneda", () => {
    const p = previewPurchase({
      currency: "USD",
      localCurrency: "DOP",
      rate: 60,
      items: [
        { quantity: 10, supplierUnitCost: 20 },
        { quantity: 10, supplierUnitCost: 10 },
      ],
      costs: [
        { amount: 100, currency: "USD" },
        { amount: 4000, currency: "DOP" },
      ],
    });
    expect(p.totalUnits).toBe(20);
    expect(p.extraTotal).toBe(10000);
    expect(p.extraPerUnit).toBe(500);
    expect(p.unitCosts).toEqual([1700, 1100]);
    expect(p.grandTotal).toBe(28000);
    expect(p.invalidCostCurrency).toBe(false);
  });

  it("compra en moneda local ignora la tasa y marca gastos en otra moneda", () => {
    const p = previewPurchase({
      currency: "DOP",
      localCurrency: "DOP",
      rate: 58,
      items: [{ quantity: 4, supplierUnitCost: 1000 }],
      costs: [{ amount: 50, currency: "EUR" }],
    });
    expect(p.unitCosts).toEqual([1000]);
    expect(p.invalidCostCurrency).toBe(true);
  });

  it("sin unidades no divide entre cero", () => {
    const p = previewPurchase({ currency: "USD", localCurrency: "DOP", rate: 60, items: [], costs: [] });
    expect(p.extraPerUnit).toBe(0);
  });
});

describe("costos y precios", () => {
  it("variación y margen", () => {
    expect(changePct(1000, 1200)).toBe(20);
    expect(changePct(null, 1200)).toBeNull();
    expect(marginPct(1800, 1000)).toBe(44.44);
  });

  it("precio sugerido mantiene el margen anterior", () => {
    // margen 50% con costo 1000 y precio 2000 → costo 1200 pide 2400
    expect(suggestedPrice(2000, 1000, 1200)).toBe(2400);
    expect(suggestedPrice(3800, 2012.31, 2845.06)).toBe(5400);
  });

  it("describe frascos completos y abiertos", () => {
    expect(describeStock(990, 100)).toBe("9 frascos + 90 ml abierto");
    expect(describeStock(100, 100)).toBe("1 frasco");
    expect(describeStock(0, 100)).toBe("0 frascos");
  });
});

describe("lectura del archivo", () => {
  it("CSV con comillas, comas internas y punto y coma", () => {
    expect(parseCsv('a,b\r\n"x, y","comilla ""z"""\n')).toEqual([
      ["a", "b"],
      ["x, y", 'comilla "z"'],
    ]);
    expect(parseCsv("codigo;cantidad\nA;1,5\n")).toEqual([
      ["codigo", "cantidad"],
      ["A", "1,5"],
    ]);
  });

  it("la plantilla se lee de vuelta sin errores", () => {
    const { rows, missingRequired, unknownHeaders } = rowsFromTable(parseCsv(templateCsv()));
    expect(missingRequired).toEqual([]);
    expect(unknownHeaders).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0].name).toBe("Perfume de ejemplo");
    const v = validateRows(rows, { existingSkus: new Set(), decantSkus: new Set(), brands: new Set() });
    expect(v.flatMap((r) => r.issues.filter((i) => i.level === "error"))).toEqual([]);
  });

  it("reconoce encabezados con acentos y alias", () => {
    const { rows } = rowsFromTable([
      ["Código", "Tamaño (ml)", "Proveedor", "Columna rara"],
      ["x1", "100", "S", "?"],
    ]);
    expect(rows[0]).toMatchObject({ sku: "x1", size_ml: "100", supplier: "S", row: 2 });
  });

  it("números en varios formatos", () => {
    expect(parseNumber("RD$ 1,500.50")).toBe(1500.5);
    expect(parseNumber("1.500,50")).toBe(1500.5);
    expect(parseNumber("1,500")).toBe(1500);
    expect(parseNumber("12,5")).toBe(12.5);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("abc")).toBeNaN();
  });

  it("fechas", () => {
    expect(parseDate("2026-01-05")).toBe("2026-01-05");
    expect(parseDate("5/1/2026")).toBe("2026-01-05");
    expect(parseDate("31/02/2026")).toBeUndefined();
    expect(parseDate("")).toBeNull();
  });
});

describe("validación de filas", () => {
  const ctx = {
    existingSkus: new Set(["L7-OI-100"]),
    decantSkus: new Set(["L7-OI-100-D5"]),
    brands: new Set(["qasr al misk"]),
  };
  const row = (over: Partial<ImportRow>): ImportRow => ({ ...emptyRow(2), ...over });

  it("código nuevo exige nombre, tamaño y precio", () => {
    const [v] = validateRows([row({ sku: "N1", quantity: "2", unit_cost: "100" })], ctx);
    expect(v.isNew).toBe(true);
    expect(v.issues.map((i) => i.field).sort()).toEqual(["name", "retail_price", "size_ml"]);
  });

  it("código existente solo necesita cantidad y costo; avisa que no cambia el precio", () => {
    const [v] = validateRows([row({ sku: "l7-oi-100", quantity: "3", unit_cost: "1500", retail_price: "1" })], ctx);
    expect(v.isNew).toBe(false);
    expect(v.issues).toEqual([
      { field: "retail_price", level: "warning", message: expect.stringMatching(/no se cambia/) },
    ]);
  });

  it("rechaza decants, cantidades decimales y costo faltante", () => {
    const [a, b] = validateRows(
      [row({ sku: "L7-OI-100-D5", quantity: "1", unit_cost: "1" }), row({ row: 3, sku: "L7-OI-100", quantity: "1.5" })],
      ctx,
    );
    expect(a.issues[0].message).toMatch(/decant/);
    expect(b.issues.map((i) => i.field)).toEqual(["quantity", "unit_cost"]);
  });

  it("avisa de marcas nuevas, códigos repetidos y filas duplicadas", () => {
    const base = { sku: "N2", name: "X", size_ml: "50", retail_price: "1000", quantity: "1", unit_cost: "500" };
    const [a, b, c] = validateRows(
      [
        row({ ...base, brand: "Marca Nueva" }),
        row({ ...base, row: 3, purchased_at: "2026-02-01" }),
        row({ ...base, row: 4, purchased_at: "2026-02-01" }),
      ],
      ctx,
    );
    expect(a.issues).toEqual([{ field: "brand", level: "warning", message: "Marca nueva: se creará" }]);
    expect(b.issues.map((i) => i.field)).toEqual(["sku"]);
    expect(c.issues.map((i) => i.field)).toEqual(["sku", "row"]);
  });
});
