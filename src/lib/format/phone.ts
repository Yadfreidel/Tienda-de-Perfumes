/** Deja solo dígitos. */
export function phoneDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Formato dominicano: 8090000000 → 809-000-0000; 18090000000 → +1 809-000-0000.
 * Otros largos se devuelven en dígitos.
 */
export function formatPhone(value: string): string {
  const d = phoneDigits(value);
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 11 && d.startsWith("1")) {
    return `+1 ${d.slice(1, 4)}-${d.slice(4, 7)}-${d.slice(7)}`;
  }
  return d;
}

/**
 * Número para wa.me: dígitos con código de país. Un número dominicano de 10
 * dígitos (809/829/849) recibe el prefijo 1.
 */
export function toWhatsAppNumber(value: string): string {
  const d = phoneDigits(value);
  if (d.length === 10 && /^(809|829|849)/.test(d)) return `1${d}`;
  return d;
}
