/**
 * Única fuente de verdad de "¿está abierta la tienda?".
 * La usan la interfaz (banner, escala de grises, cuenta regresiva) y el
 * servidor (bloqueo del envío de pedidos). Siempre en la zona del negocio.
 */
import { BUSINESS_TIMEZONE, zonedParts, zonedTimeToUtc } from "@/lib/format/datetime";

export type Shift = { opens: string; closes: string };

export type WeeklyShift = {
  weekday: number; // 0 = domingo
  opens_at: string; // "09:00" o "09:00:00"
  closes_at: string; // "19:00", admite "24:00"
};

export type SpecialDay = {
  date: string; // "YYYY-MM-DD" en la zona del negocio
  label: string;
  closed: boolean;
  shifts: Shift[];
};

export type ManualOverride = "auto" | "open" | "closed";

export type StoreStatusInput = {
  now: Date;
  weekly: WeeklyShift[];
  specialDays?: SpecialDay[];
  override?: ManualOverride;
  timeZone?: string;
  /** Días hacia adelante para buscar la próxima apertura. */
  horizonDays?: number;
};

export type StoreStatus = {
  abierto: boolean;
  proximaApertura: Date | null;
  proximoCierre: Date | null;
  /** Por qué: horario normal, día especial o interruptor manual. */
  motivo: "horario" | "especial" | "manual";
  /** Nombre del día especial de hoy, si aplica (ej. "Navidad"). */
  diaEspecial: string | null;
};

type Interval = { start: number; end: number; special: boolean };

function parseClock(value: string): [number, number] {
  const [h, m] = value.split(":").map(Number);
  return [h, m ?? 0];
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Turnos en instantes UTC desde ayer hasta horizonDays adelante, unidos si se tocan. */
function buildIntervals(input: Required<Omit<StoreStatusInput, "override">>): Interval[] {
  const { now, weekly, specialDays, timeZone, horizonDays } = input;
  const today = zonedParts(now, timeZone);
  const specials = new Map(specialDays.map((s) => [s.date, s]));
  const raw: Interval[] = [];

  for (let offset = -1; offset <= horizonDays; offset++) {
    // Date.UTC normaliza días fuera de rango (fin de mes/año).
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
    const y = day.getUTCFullYear();
    const m = day.getUTCMonth() + 1;
    const d = day.getUTCDate();
    const special = specials.get(dateKey(y, m, d));

    const shifts: Shift[] = special
      ? special.closed
        ? []
        : special.shifts
      : weekly.filter((w) => w.weekday === day.getUTCDay()).map((w) => ({ opens: w.opens_at, closes: w.closes_at }));

    for (const shift of shifts) {
      const [oh, om] = parseClock(shift.opens);
      const [ch, cm] = parseClock(shift.closes);
      const start = zonedTimeToUtc(y, m, d, oh, om, timeZone).getTime();
      const end = zonedTimeToUtc(y, m, d, ch, cm, timeZone).getTime();
      if (end > start) raw.push({ start, end, special: Boolean(special) });
    }
  }

  raw.sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const interval of raw) {
    const last = merged.at(-1);
    if (last && interval.start <= last.end) {
      last.end = Math.max(last.end, interval.end);
      last.special ||= interval.special;
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

export function getStoreStatus(input: StoreStatusInput): StoreStatus {
  const timeZone = input.timeZone ?? BUSINESS_TIMEZONE;
  const specialDays = input.specialDays ?? [];
  const override = input.override ?? "auto";
  const today = zonedParts(input.now, timeZone);
  const todaySpecial = specialDays.find((s) => s.date === dateKey(today.year, today.month, today.day)) ?? null;

  if (override !== "auto") {
    return {
      abierto: override === "open",
      proximaApertura: null,
      proximoCierre: null,
      motivo: "manual",
      diaEspecial: todaySpecial?.label ?? null,
    };
  }

  const intervals = buildIntervals({
    now: input.now,
    weekly: input.weekly,
    specialDays,
    timeZone,
    horizonDays: input.horizonDays ?? 14,
  });
  const t = input.now.getTime();
  const current = intervals.find((i) => i.start <= t && t < i.end);

  if (current) {
    const next = intervals.find((i) => i.start >= current.end);
    return {
      abierto: true,
      proximoCierre: new Date(current.end),
      proximaApertura: next ? new Date(next.start) : null,
      motivo: todaySpecial ? "especial" : "horario",
      diaEspecial: todaySpecial?.label ?? null,
    };
  }

  const next = intervals.find((i) => i.start > t);
  return {
    abierto: false,
    proximaApertura: next ? new Date(next.start) : null,
    proximoCierre: null,
    motivo: todaySpecial ? "especial" : "horario",
    diaEspecial: todaySpecial?.label ?? null,
  };
}
