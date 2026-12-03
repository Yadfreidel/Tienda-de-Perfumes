/**
 * Formato de dinero. Los montos llegan de la base como number (numeric de
 * PostgreSQL vía PostgREST) o string; nunca se hacen cálculos con float aquí,
 * solo se muestran.
 */
export const DEFAULT_CURRENCY_SYMBOL = "RD$";

const formatters = new Map<number, Intl.NumberFormat>();

function formatter(decimals: number): Intl.NumberFormat {
  let f = formatters.get(decimals);
  if (!f) {
    f = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatters.set(decimals, f);
  }
  return f;
}

/** "RD$ 2,500" o "RD$ 2,500.50" (solo muestra centavos si los hay). */
export function formatMoney(
  amount: number | string | null | undefined,
  symbol: string = DEFAULT_CURRENCY_SYMBOL,
): string {
  const value = Number(amount ?? 0);
  if (!Number.isFinite(value)) return `${symbol} 0`;
  const hasCents = Math.round(value * 100) % 100 !== 0;
  const sign = value < 0 ? "-" : "";
  return `${sign}${symbol} ${formatter(hasCents ? 2 : 0).format(Math.abs(value))}`;
}

/** Suma en centavos enteros para evitar errores de coma flotante. */
export function toCents(amount: number | string): number {
  return Math.round(Number(amount) * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}
