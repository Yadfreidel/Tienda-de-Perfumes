/**
 * Lectura y validación del archivo de importación (CSV o Excel) en el
 * navegador, ANTES de enviar nada a la base. La base vuelve a validar.
 */

export type ImportRow = {
  /** Número de fila en el archivo (la 1 es el encabezado). */
  row: number;
  sku: string;
  name: string;
  brand: string;
  category: string;
  gender: string;
  size_ml: string;
  quantity: string;
  unit_cost: string;
  supplier: string;
  purchased_at: string;
  retail_price: string;
  wholesale_price: string;
  image_url: string;
};

export type ImportField = Exclude<keyof ImportRow, "row">;

export const IMPORT_COLUMNS: { key: ImportField; header: string; required?: boolean; hint: string }[] = [
  { key: "sku", header: "codigo", required: true, hint: "Código único del frasco (SKU)" },
  { key: "name", header: "nombre", hint: "Obligatorio si el código es nuevo" },
  { key: "brand", header: "marca", hint: "Se crea si no existe" },
  { key: "category", header: "categoria", hint: "Árabes, Diseñador, Nicho…" },
  { key: "gender", header: "genero", hint: "hombre, mujer o unisex" },
  { key: "size_ml", header: "tamano_ml", hint: "Obligatorio si el código es nuevo" },
  { key: "quantity", header: "cantidad", hint: "Frascos en existencia" },
  { key: "unit_cost", header: "costo_unitario", hint: "Costo real por frasco en moneda local" },
  { key: "supplier", header: "suplidor", hint: "Se crea si no existe" },
  { key: "purchased_at", header: "fecha_compra", hint: "AAAA-MM-DD o DD/MM/AAAA" },
  { key: "retail_price", header: "precio_detalle", hint: "Obligatorio si el código es nuevo" },
  { key: "wholesale_price", header: "precio_mayorista", hint: "Opcional" },
  { key: "image_url", header: "foto_url", hint: "Opcional; también puede subir fotos en bloque" },
];

const ALIASES: Record<string, ImportField> = {
  codigo: "sku",
  sku: "sku",
  codigo_de_barras: "sku",
  nombre: "name",
  producto: "name",
  marca: "brand",
  categoria: "category",
  genero: "gender",
  tamano: "size_ml",
  tamano_ml: "size_ml",
  ml: "size_ml",
  cantidad: "quantity",
  existencia: "quantity",
  stock: "quantity",
  costo: "unit_cost",
  costo_unitario: "unit_cost",
  suplidor: "supplier",
  proveedor: "supplier",
  fecha: "purchased_at",
  fecha_compra: "purchased_at",
  fecha_de_compra: "purchased_at",
  precio: "retail_price",
  precio_detalle: "retail_price",
  precio_mayorista: "wholesale_price",
  foto: "image_url",
  foto_url: "image_url",
  imagen: "image_url",
};

export function normalizeHeader(h: string): string {
  return h
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\(.*?\)/g, (m) => `_${m.slice(1, -1)}`)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** CSV con comillas; detecta coma o punto y coma (Excel en español usa ";"). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

function cellText(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  return String(v).trim();
}

export type SheetResult = { rows: ImportRow[]; unknownHeaders: string[]; missingRequired: string[] };

/** Convierte una tabla (CSV o Excel) en filas con nombre de columna. */
export function rowsFromTable(table: unknown[][]): SheetResult {
  const [header = [], ...body] = table;
  const map = new Map<number, ImportField>();
  const unknownHeaders: string[] = [];
  header.forEach((h, idx) => {
    const key = ALIASES[normalizeHeader(cellText(h))];
    if (key && ![...map.values()].includes(key)) map.set(idx, key);
    else if (cellText(h)) unknownHeaders.push(cellText(h));
  });
  const present = new Set(map.values());
  const missingRequired = IMPORT_COLUMNS.filter((c) => c.required && !present.has(c.key)).map((c) => c.header);

  const rows: ImportRow[] = [];
  body.forEach((cells, i) => {
    if (!cells.some((c) => cellText(c) !== "")) return;
    const r = emptyRow(i + 2);
    map.forEach((key, idx) => {
      r[key] = cellText(cells[idx]);
    });
    rows.push(r);
  });
  return { rows, unknownHeaders, missingRequired };
}

export function emptyRow(row: number): ImportRow {
  return {
    row,
    sku: "",
    name: "",
    brand: "",
    category: "",
    gender: "",
    size_ml: "",
    quantity: "",
    unit_cost: "",
    supplier: "",
    purchased_at: "",
    retail_price: "",
    wholesale_price: "",
    image_url: "",
  };
}

/**
 * Número desde texto de hoja de cálculo: "RD$ 1,500.50", "1.500,50", "1500".
 * Devuelve null si está vacío y NaN si no es un número.
 */
export function parseNumber(text: string): number | null {
  const t = text.replace(/[^\d.,-]/g, "");
  if (t === "" || t === "-") return text.trim() === "" ? null : Number.NaN;
  let normalized = t;
  const lastDot = t.lastIndexOf(".");
  const lastComma = t.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // El último separador es el decimal.
    normalized = lastComma > lastDot ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  } else if (lastComma >= 0) {
    const decimals = t.length - lastComma - 1;
    normalized = (t.match(/,/g)?.length ?? 0) === 1 && decimals !== 3 ? t.replace(",", ".") : t.replace(/,/g, "");
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** Fecha como AAAA-MM-DD. Acepta AAAA-MM-DD, DD/MM/AAAA y DD-MM-AAAA. */
export function parseDate(text: string): string | null | undefined {
  const t = text.trim();
  if (!t) return null;
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t))) {
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else return undefined;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return undefined;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export type RowIssue = { field: ImportField | "row"; message: string; level: "error" | "warning" };

export type ValidationContext = {
  /** Códigos (en mayúsculas) que ya existen como frascos. */
  existingSkus: Set<string>;
  /** Códigos que existen como decants (no se pueden importar). */
  decantSkus: Set<string>;
  /** Nombres de marca existentes, en minúsculas. */
  brands: Set<string>;
};

export type ValidatedRow = { row: ImportRow; issues: RowIssue[]; isNew: boolean };

export function validateRows(rows: ImportRow[], ctx: ValidationContext): ValidatedRow[] {
  const seen = new Map<string, number>();
  // El primer renglón de cada código nuevo define el producto.
  const firstOfSku = new Set<number>();
  for (const r of rows) {
    const sku = r.sku.trim().toUpperCase();
    if (sku && !seen.has(sku)) {
      seen.set(sku, r.row);
      firstOfSku.add(r.row);
    }
  }
  const dupKeys = new Map<string, number>();

  return rows.map((r) => {
    const issues: RowIssue[] = [];
    const err = (field: RowIssue["field"], message: string) => issues.push({ field, message, level: "error" });
    const warn = (field: RowIssue["field"], message: string) => issues.push({ field, message, level: "warning" });

    const sku = r.sku.trim().toUpperCase();
    const isNew = sku !== "" && !ctx.existingSkus.has(sku);
    if (!sku) err("sku", "Falta el código");
    else if (ctx.decantSkus.has(sku)) err("sku", "Es un decant: importe el frasco madre");

    const qty = parseNumber(r.quantity);
    if (qty !== null && (Number.isNaN(qty) || qty < 0 || !Number.isInteger(qty))) {
      err("quantity", "Cantidad inválida (número entero)");
    }
    const cost = parseNumber(r.unit_cost);
    if (cost !== null && (Number.isNaN(cost) || cost < 0)) err("unit_cost", "Costo inválido");
    if ((qty ?? 0) > 0 && cost === null) err("unit_cost", "Falta el costo unitario");

    const price = parseNumber(r.retail_price);
    if (price !== null && (Number.isNaN(price) || price < 0)) err("retail_price", "Precio inválido");
    const wholesale = parseNumber(r.wholesale_price);
    if (wholesale !== null && (Number.isNaN(wholesale) || wholesale < 0)) err("wholesale_price", "Precio inválido");
    const size = parseNumber(r.size_ml);
    if (size !== null && (Number.isNaN(size) || size <= 0)) err("size_ml", "Tamaño inválido");

    if (parseDate(r.purchased_at) === undefined) err("purchased_at", "Fecha inválida (use AAAA-MM-DD)");
    if (r.gender && !["hombre", "mujer", "unisex"].includes(r.gender.trim().toLowerCase())) {
      err("gender", "Use hombre, mujer o unisex");
    }
    if (r.image_url && !/^https:\/\//i.test(r.image_url.trim())) err("image_url", "La foto debe ser un enlace https");

    if (isNew && firstOfSku.has(r.row)) {
      if (!r.name.trim()) err("name", "Falta el nombre (código nuevo)");
      if (size === null) err("size_ml", "Falta el tamaño (código nuevo)");
      if (price === null) err("retail_price", "Falta el precio detalle (código nuevo)");
      if (r.brand.trim() && !ctx.brands.has(r.brand.trim().toLowerCase())) warn("brand", "Marca nueva: se creará");
    }
    if (!isNew && sku && price !== null) warn("retail_price", "El código ya existe: su precio no se cambia");
    if (sku && !firstOfSku.has(r.row)) {
      warn("sku", `Código repetido (fila ${seen.get(sku)}): se crea otro lote`);
    }
    const dupKey = `${sku}|${parseDate(r.purchased_at) ?? ""}|${r.unit_cost}`;
    if (sku && dupKeys.has(dupKey)) warn("row", `Igual a la fila ${dupKeys.get(dupKey)}: ¿está duplicada?`);
    else if (sku) dupKeys.set(dupKey, r.row);

    return { row: r, issues, isNew };
  });
}

/** Fila lista para import_inventory (números ya convertidos). */
export function toPayloadRow(r: ImportRow) {
  const num = (t: string) => {
    const n = parseNumber(t);
    return n === null || Number.isNaN(n) ? null : n;
  };
  return {
    row: r.row,
    sku: r.sku.trim().toUpperCase(),
    name: r.name.trim(),
    brand: r.brand.trim(),
    category: r.category.trim(),
    gender: r.gender.trim().toLowerCase(),
    size_ml: num(r.size_ml),
    quantity: num(r.quantity) ?? 0,
    unit_cost: num(r.unit_cost),
    supplier: r.supplier.trim(),
    purchased_at: parseDate(r.purchased_at) ?? null,
    retail_price: num(r.retail_price),
    wholesale_price: num(r.wholesale_price),
    image_url: r.image_url.trim() || null,
  };
}

/** Plantilla CSV (con BOM para que Excel respete los acentos). */
export function templateCsv(): string {
  const header = IMPORT_COLUMNS.map((c) => c.header).join(",");
  const example = [
    "L7-EJ-100,Perfume de ejemplo,Marca Ejemplo,Árabes,unisex,100,5,1500,Suplidor Ejemplo,2026-01-15,3500,2900,",
    "L7-EJ-100,,,,,,3,1650,Suplidor Ejemplo,2026-03-10,,,",
  ];
  return `﻿${[header, ...example].join("\r\n")}\r\n`;
}
