import type { Receivable } from "./queries";

const esc = (v: string | number) => {
  const s = String(v);
  // Evita fórmulas al abrir en Excel y escapa comillas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function receivablesCsv(rows: (Receivable & { name: string; phone: string })[]): string {
  const head = [
    "Cliente",
    "Teléfono",
    "Saldo",
    "Vencido",
    "Al día",
    "1-30",
    "31-60",
    "61-90",
    "+90",
    "Facturas",
    "Días vencido",
  ];
  const body = rows.map((r) =>
    [
      r.name,
      r.phone,
      r.balance.toFixed(2),
      r.overdue.toFixed(2),
      r.bucket_current.toFixed(2),
      r.bucket_1_30.toFixed(2),
      r.bucket_31_60.toFixed(2),
      r.bucket_61_90.toFixed(2),
      r.bucket_90_plus.toFixed(2),
      r.open_invoices,
      r.max_days_overdue,
    ]
      .map(esc)
      .join(","),
  );
  return [head.map(esc).join(","), ...body].join("\r\n");
}
