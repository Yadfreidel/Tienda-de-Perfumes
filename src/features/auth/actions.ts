"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { SITE_URL } from "@/lib/env";
import { getServerSupabase } from "@/lib/supabase/server";

export type AuthState = { error?: string; message?: string; fields?: Record<string, string> };

/** Solo rutas internas como destino tras ingresar (evita redirecciones abiertas). */
function safeNext(value: FormDataEntryValue | null, fallback = "/cuenta"): string {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") ? v : fallback;
}

const loginSchema = z.object({
  email: z.email("Correo inválido"),
  password: z.string().min(1, "Escribe tu contraseña"),
});

export async function signIn(_prev: AuthState, form: FormData): Promise<AuthState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await getServerSupabase();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return {
      error: /confirm/i.test(error.message)
        ? "Confirma tu correo antes de ingresar."
        : "Correo o contraseña incorrectos.",
    };
  }
  redirect(safeNext(form.get("next")));
}

const signUpSchema = z.object({
  full_name: z.string().trim().min(2, "Escribe tu nombre").max(120),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().min(7, "Teléfono inválido").max(15, "Teléfono inválido")),
  email: z.email("Correo inválido"),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres").max(72),
  accept: z.literal("on", { error: "Debes aceptar la política de privacidad" }),
});

export async function signUp(_prev: AuthState, form: FormData): Promise<AuthState> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { email, password, full_name, phone } = parsed.data;

  const supabase = await getServerSupabase();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name, phone },
      emailRedirectTo: `${SITE_URL}/auth/confirmar?next=/cuenta`,
    },
  });
  if (error) {
    return {
      error: /registered|exists/i.test(error.message)
        ? "Ya existe una cuenta con ese correo."
        : /rate|seconds/i.test(error.message)
          ? "Demasiados intentos. Espera un momento."
          : "No pudimos crear la cuenta. Inténtalo de nuevo.",
    };
  }
  if (data.session) redirect("/cuenta");
  return { message: "Te enviamos un correo para confirmar tu cuenta." };
}

export async function signOut(): Promise<void> {
  const supabase = await getServerSupabase();
  await supabase.auth.signOut();
  redirect("/");
}

export async function requestPasswordReset(_prev: AuthState, form: FormData): Promise<AuthState> {
  const parsed = z.email("Correo inválido").safeParse(form.get("email"));
  if (!parsed.success) return { error: "Correo inválido" };
  const supabase = await getServerSupabase();
  await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${SITE_URL}/auth/confirmar?next=/cuenta/clave`,
  });
  // Misma respuesta exista o no la cuenta.
  return { message: "Si el correo está registrado, recibirás un enlace para cambiar tu contraseña." };
}

export async function updatePassword(_prev: AuthState, form: FormData): Promise<AuthState> {
  const parsed = z.string().min(8, "Mínimo 8 caracteres").max(72).safeParse(form.get("password"));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await getServerSupabase();
  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { error: "No se pudo cambiar la contraseña." };
  return { message: "Contraseña actualizada." };
}
