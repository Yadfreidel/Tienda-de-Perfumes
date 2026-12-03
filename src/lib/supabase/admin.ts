import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Cliente con la llave secreta (service_role): salta RLS.
 * SOLO en el servidor y solo para lo que el usuario no puede hacer con su
 * sesión: crear pedidos validados y administrar cuentas de Auth.
 */
export function getAdminSupabase(): SupabaseClient<Database> {
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error("Falta SUPABASE_SECRET_KEY en el entorno del servidor");
  }
  return createClient<Database>(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
