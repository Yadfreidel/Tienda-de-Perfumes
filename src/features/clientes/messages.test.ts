import { describe, expect, it } from "vitest";
import { applicationMessage, reminderMessage } from "./messages";

describe("mensajes de clientes", () => {
  it("recordatorio lista facturas y lo vencido", () => {
    const m = reminderMessage({
      name: "Ana",
      businessName: "Limen 7",
      balance: "RD$ 2,000.00",
      overdue: "RD$ 1,300.00",
      invoices: [
        { code: "F-000001", balance: "RD$ 1,300.00", due: "01/11/2026" },
        { code: "F-000002", balance: "RD$ 700.00", due: null },
      ],
    });
    expect(m).toContain("saldo pendiente de RD$ 2,000.00, de los cuales RD$ 1,300.00 ya vencieron");
    expect(m).toContain("• F-000001: RD$ 1,300.00 (vence 01/11/2026)");
    expect(m).toContain("• F-000002: RD$ 700.00\n");
  });

  it("aprobación incluye el enlace al mayoreo; rechazo incluye el motivo", () => {
    expect(applicationMessage({ name: "Ana", businessName: "L7", approved: true, storeUrl: "https://x.do" })).toContain(
      "https://x.do/mayoreo",
    );
    const r = applicationMessage({ name: "Ana", businessName: "L7", approved: false, note: "Falta RNC", storeUrl: "" });
    expect(r).toContain("Motivo: Falta RNC");
    expect(r).not.toContain("/mayoreo");
  });
});
