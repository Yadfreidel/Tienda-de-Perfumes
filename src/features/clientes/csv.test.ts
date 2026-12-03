import { describe, expect, it } from "vitest";
import { receivablesCsv } from "./csv";

const base = {
  customer_id: "x",
  balance: 2000,
  overdue: 1300,
  open_invoices: 2,
  oldest_due: null,
  max_days_overdue: 40,
  bucket_current: 700,
  bucket_1_30: 0,
  bucket_31_60: 1300,
  bucket_61_90: 0,
  bucket_90_plus: 0,
};

describe("receivablesCsv", () => {
  it("encabezado y montos con dos decimales", () => {
    const [head, row] = receivablesCsv([{ ...base, name: "Tienda Ana", phone: "8095550000" }]).split("\r\n");
    expect(head.startsWith("Cliente,Teléfono,Saldo")).toBe(true);
    expect(row).toBe("Tienda Ana,8095550000,2000.00,1300.00,700.00,0.00,1300.00,0.00,0.00,2,40");
  });

  it("escapa comas y neutraliza fórmulas", () => {
    const row = receivablesCsv([{ ...base, name: "=HYPERLINK(1), S.R.L.", phone: "" }]).split("\r\n")[1];
    expect(row.startsWith(`"'=HYPERLINK(1), S.R.L."`)).toBe(true);
  });
});
