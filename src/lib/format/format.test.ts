import { describe, expect, it } from "vitest";
import { formatClock, formatDuration, formatTime12, zonedParts, zonedTimeToUtc } from "./datetime";
import { formatMoney } from "./money";
import { formatPhone, toWhatsAppNumber } from "./phone";

describe("formatMoney", () => {
  it.each([
    [2500, "RD$ 2,500"],
    [6800, "RD$ 6,800"],
    [650.5, "RD$ 650.50"],
    ["1234567.891", "RD$ 1,234,567.89"],
    [0, "RD$ 0"],
    [-200, "-RD$ 200"],
    [null, "RD$ 0"],
  ])("%s → %s", (input, expected) => {
    expect(formatMoney(input)).toBe(expected);
  });

  it("acepta otro símbolo", () => {
    expect(formatMoney(10, "US$")).toBe("US$ 10");
  });
});

describe("fechas en America/Santo_Domingo", () => {
  it("convierte hora de pared a UTC (UTC-4)", () => {
    expect(zonedTimeToUtc(2026, 12, 3, 19, 0).toISOString()).toBe("2026-12-03T23:00:00.000Z");
    expect(zonedTimeToUtc(2026, 12, 3, 24, 0).toISOString()).toBe("2026-12-04T04:00:00.000Z");
  });

  it("lee la hora local aunque el servidor esté en UTC", () => {
    const p = zonedParts(new Date("2026-12-04T02:30:00Z"));
    expect(p).toMatchObject({ year: 2026, month: 12, day: 3, hour: 22, minute: 30, weekday: 4 });
  });

  it("formatea horas en 12 h", () => {
    expect(formatTime12(new Date("2026-12-03T23:00:00Z"))).toBe("7:00 p.m.");
    expect(formatTime12(new Date("2026-12-03T13:05:00Z"))).toBe("9:05 a.m.");
    expect(formatClock("12:00")).toBe("12:00 p.m.");
    expect(formatClock("00:30:00")).toBe("12:30 a.m.");
  });

  it.each([
    [(2 * 3600 + 35 * 60) * 1000, "2 h 35 min"],
    [3600 * 1000, "1 h"],
    [(5 * 60 + 7) * 1000, "5 min 7 s"],
    [42 * 1000, "42 s"],
    [26 * 3600 * 1000, "1 d 2 h"],
    [-5, "0 s"],
  ])("duración %d ms → %s", (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });
});

describe("teléfonos", () => {
  it("formatea números dominicanos", () => {
    expect(formatPhone("8090000000")).toBe("809-000-0000");
    expect(formatPhone("1 (809) 555-1234")).toBe("+1 809-555-1234");
  });

  it("prepara el número para wa.me", () => {
    expect(toWhatsAppNumber("829-555-1234")).toBe("18295551234");
    expect(toWhatsAppNumber("+34 600 000 000")).toBe("34600000000");
  });
});
