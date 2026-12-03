/**
 * Fechas y zona horaria. Se guarda en UTC y se muestra en la zona del negocio
 * (America/Santo_Domingo por defecto), nunca en la del teléfono del cliente.
 */
export const BUSINESS_TIMEZONE = "America/Santo_Domingo";

export type ZonedParts = {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = domingo
};

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      weekday: "short",
    });
    partsFormatters.set(timeZone, f);
  }
  return f;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Fecha y hora de pared en la zona indicada. */
export function zonedParts(date: Date, timeZone: string = BUSINESS_TIMEZONE): ZonedParts {
  const out: Partial<ZonedParts> = {};
  for (const p of partsFormatter(timeZone).formatToParts(date)) {
    if (p.type === "weekday") out.weekday = WEEKDAYS[p.value];
    else if (p.type !== "literal" && p.type !== "dayPeriod" && p.type !== "era") {
      (out as Record<string, number>)[p.type] = Number(p.value);
    }
  }
  return out as ZonedParts;
}

/** Diferencia (ms) entre la hora de pared en la zona y UTC para ese instante. */
function offsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Instante UTC de una hora de pared en la zona. Acepta día fuera de rango
 * (ej. day = 32) y hora 24:00, que se normalizan.
 */
export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string = BUSINESS_TIMEZONE,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = guess - offsetMs(new Date(guess), timeZone);
  const second = guess - offsetMs(new Date(first), timeZone);
  return new Date(second);
}

/** "7:00 p.m." */
export function formatTime12(date: Date, timeZone: string = BUSINESS_TIMEZONE): string {
  const { hour, minute } = zonedParts(date, timeZone);
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "a.m." : "p.m."}`;
}

/** "08:30" → "8:30 a.m." */
export function formatClock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const hour = h % 24;
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${hour < 12 ? "a.m." : "p.m."}`;
}

export const WEEKDAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;

/** "2 h 35 min", "35 min 10 s", "45 s", "3 d 4 h". */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d > 0) return h > 0 ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  if (m > 0) return `${m} min ${s} s`;
  return `${s} s`;
}

/** Fecha y hora legible en la zona del negocio: "3 dic. 2026, 4:05 p.m." */
export function formatDateTime(value: string | Date, timeZone: string = BUSINESS_TIMEZONE): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("es-DO", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
