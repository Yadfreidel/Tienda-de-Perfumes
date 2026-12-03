import { describe, expect, it } from "vitest";
import { getStoreStatus, type SpecialDay, type WeeklyShift } from "./store-status";

// Santo Domingo = UTC-4 todo el año (sin horario de verano).
const at = (iso: string) => new Date(`${iso}-04:00`);

// Lunes a sábado 9–13 y 15–19; domingo 10–14.
const WEEKLY: WeeklyShift[] = [
  ...[1, 2, 3, 4, 5, 6].flatMap((weekday) => [
    { weekday, opens_at: "09:00:00", closes_at: "13:00:00" },
    { weekday, opens_at: "15:00:00", closes_at: "19:00:00" },
  ]),
  { weekday: 0, opens_at: "10:00:00", closes_at: "14:00:00" },
];

describe("getStoreStatus", () => {
  it("abierto en el primer turno; cierra a la 1:00 p.m.", () => {
    // 2026-12-03 es jueves
    const s = getStoreStatus({ now: at("2026-12-03T10:30:00"), weekly: WEEKLY });
    expect(s.abierto).toBe(true);
    expect(s.proximoCierre).toEqual(at("2026-12-03T13:00:00"));
    expect(s.proximaApertura).toEqual(at("2026-12-03T15:00:00"));
  });

  it("cerrado en la pausa del mediodía; abre a las 3:00 p.m.", () => {
    const s = getStoreStatus({ now: at("2026-12-03T13:00:00"), weekly: WEEKLY });
    expect(s.abierto).toBe(false);
    expect(s.proximaApertura).toEqual(at("2026-12-03T15:00:00"));
  });

  it("la hora exacta de cierre ya cuenta como cerrado y la de apertura como abierto", () => {
    expect(getStoreStatus({ now: at("2026-12-03T19:00:00"), weekly: WEEKLY }).abierto).toBe(false);
    expect(getStoreStatus({ now: at("2026-12-03T09:00:00"), weekly: WEEKLY }).abierto).toBe(true);
  });

  it("de noche: la próxima apertura es mañana", () => {
    const s = getStoreStatus({ now: at("2026-12-03T21:00:00"), weekly: WEEKLY });
    expect(s.abierto).toBe(false);
    expect(s.proximaApertura).toEqual(at("2026-12-04T09:00:00"));
  });

  it("sábado de noche abre el domingo a las 10", () => {
    const s = getStoreStatus({ now: at("2026-12-05T20:00:00"), weekly: WEEKLY });
    expect(s.proximaApertura).toEqual(at("2026-12-06T10:00:00"));
  });

  it("usa la hora de Santo Domingo, no la UTC del servidor", () => {
    // 2026-12-04T01:00Z = 3 dic 21:00 en Santo Domingo → cerrado.
    const s = getStoreStatus({ now: new Date("2026-12-04T01:00:00Z"), weekly: WEEKLY });
    expect(s.abierto).toBe(false);
    // 2026-12-03T14:00Z = 10:00 en Santo Domingo → abierto.
    expect(getStoreStatus({ now: new Date("2026-12-03T14:00:00Z"), weekly: WEEKLY }).abierto).toBe(true);
  });

  it("feriado cerrado todo el día", () => {
    const special: SpecialDay[] = [{ date: "2026-12-25", label: "Navidad", closed: true, shifts: [] }];
    const s = getStoreStatus({ now: at("2026-12-25T11:00:00"), weekly: WEEKLY, specialDays: special });
    expect(s.abierto).toBe(false);
    expect(s.diaEspecial).toBe("Navidad");
    expect(s.motivo).toBe("especial");
    expect(s.proximaApertura).toEqual(at("2026-12-26T09:00:00"));
  });

  it("la víspera del feriado calcula la apertura saltándolo", () => {
    const special: SpecialDay[] = [{ date: "2026-12-25", label: "Navidad", closed: true, shifts: [] }];
    const s = getStoreStatus({ now: at("2026-12-24T20:00:00"), weekly: WEEKLY, specialDays: special });
    expect(s.proximaApertura).toEqual(at("2026-12-26T09:00:00"));
  });

  it("día con horario especial reemplaza al normal", () => {
    const special: SpecialDay[] = [
      { date: "2026-12-24", label: "Nochebuena", closed: false, shifts: [{ opens: "09:00", closes: "15:00" }] },
    ];
    const open = getStoreStatus({ now: at("2026-12-24T14:00:00"), weekly: WEEKLY, specialDays: special });
    expect(open.abierto).toBe(true);
    expect(open.proximoCierre).toEqual(at("2026-12-24T15:00:00"));
    const closed = getStoreStatus({ now: at("2026-12-24T16:00:00"), weekly: WEEKLY, specialDays: special });
    expect(closed.abierto).toBe(false);
  });

  it("interruptor manual fuerza abierto o cerrado", () => {
    const forcedOpen = getStoreStatus({ now: at("2026-12-03T23:00:00"), weekly: WEEKLY, override: "open" });
    expect(forcedOpen).toMatchObject({ abierto: true, motivo: "manual" });
    const forcedClosed = getStoreStatus({ now: at("2026-12-03T10:00:00"), weekly: WEEKLY, override: "closed" });
    expect(forcedClosed).toMatchObject({ abierto: false, motivo: "manual", proximaApertura: null });
  });

  it("turnos que se tocan a medianoche se unen (22–24 y 0–2)", () => {
    const weekly: WeeklyShift[] = [
      { weekday: 4, opens_at: "22:00", closes_at: "24:00" },
      { weekday: 5, opens_at: "00:00", closes_at: "02:00" },
    ];
    const s = getStoreStatus({ now: at("2026-12-03T23:30:00"), weekly });
    expect(s.abierto).toBe(true);
    expect(s.proximoCierre).toEqual(at("2026-12-04T02:00:00"));
  });

  it("sin horario configurado queda cerrado y sin próxima apertura", () => {
    const s = getStoreStatus({ now: at("2026-12-03T10:00:00"), weekly: [] });
    expect(s).toMatchObject({ abierto: false, proximaApertura: null });
  });

  it("cruza fin de año", () => {
    const special: SpecialDay[] = [{ date: "2027-01-01", label: "Año Nuevo", closed: true, shifts: [] }];
    const s = getStoreStatus({ now: at("2026-12-31T20:00:00"), weekly: WEEKLY, specialDays: special });
    // 1 ene cerrado; 2 ene 2027 es sábado
    expect(s.proximaApertura).toEqual(at("2027-01-02T09:00:00"));
  });
});
