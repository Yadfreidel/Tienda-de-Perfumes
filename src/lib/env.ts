/**
 * Variables de entorno públicas. Las secretas viven en src/lib/supabase/admin.ts
 * (solo servidor). Ver .env.example.
 */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

/** true cuando hay proyecto de Supabase configurado. */
export const isSupabaseConfigured = SUPABASE_URL.length > 0 && SUPABASE_PUBLISHABLE_KEY.length > 0;

let warned = false;
export function warnNotConfigured(context: string) {
  if (warned) return;
  warned = true;
  console.warn(
    `[Limen 7] Supabase no está configurado (${context}). ` +
      "Copia .env.example a .env.local y completa las llaves. Se muestran datos vacíos.",
  );
}
