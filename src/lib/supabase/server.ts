import "server-only";

import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/env";
import type { Database } from "./database.types";

export type TypedSupabase = SupabaseClient<Database>;

/**
 * Cliente con la sesión del usuario (lee cookies). Usar solo dentro de
 * <Suspense>, Server Actions o Route Handlers. RLS aplica.
 */
export async function getServerSupabase(): Promise<TypedSupabase> {
  const cookieStore = await cookies();
  return createServerClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) cookieStore.set(name, value, options);
        } catch {
          // Desde un Server Component no se pueden escribir cookies; proxy.ts
          // se encarga de refrescar la sesión.
        }
      },
    },
  });
}

/**
 * Cliente anónimo SIN cookies: solo datos públicos. Apto para funciones con
 * 'use cache' (catálogo, configuración, tema, horario).
 */
export function getPublicSupabase(): TypedSupabase {
  return createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
