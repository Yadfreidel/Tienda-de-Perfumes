/**
 * Prepara un proyecto de Supabase de DESARROLLO:
 *  1. Crea un usuario de prueba por rol (propietario, admin, cajero, mayorista, cliente).
 *  2. Sube el logo de supabase/seed-assets/logo.png al bucket public-assets y lo
 *     registra en theme_settings (solo si todavía no hay logo).
 *
 * Uso: npm run setup:dev
 * Lee .env.local. Las contraseñas salen de DEV_USERS_PASSWORD o se generan al
 * azar y se imprimen en la consola (no se guardan en el repositorio).
 *
 * Es idempotente: si el usuario ya existe, solo verifica su rol.
 * NO lo ejecutes contra producción.
 */
import { config } from "dotenv";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types";

config({ path: ".env.local" });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !secret) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SECRET_KEY en .env.local");
  process.exit(1);
}
if (process.env.ALLOW_SETUP_DEV !== "1" && /prod/i.test(process.env.VERCEL_ENV ?? "")) {
  console.error("Parece un entorno de producción. Se cancela.");
  process.exit(1);
}

const admin = createClient<Database>(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

const USERS = [
  { role: "owner", email: "propietario@limen7.test", name: "Propietario de prueba" },
  { role: "admin", email: "admin@limen7.test", name: "Administrador de prueba" },
  { role: "cashier", email: "cajero@limen7.test", name: "Cajero de prueba" },
  { role: "wholesale", email: "mayorista@limen7.test", name: "Mayorista de prueba" },
  { role: "customer", email: "cliente@limen7.test", name: "Cliente de prueba" },
] as const;

async function findUser(email: string) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function setupUsers() {
  const password = process.env.DEV_USERS_PASSWORD ?? `L7-${randomBytes(9).toString("base64url")}`;
  const created: string[] = [];
  for (const u of USERS) {
    let user = await findUser(u.email);
    if (!user) {
      const { data, error } = await admin.auth.admin.createUser({
        email: u.email,
        password,
        email_confirm: true,
        user_metadata: { full_name: u.name },
      });
      if (error) throw new Error(`${u.email}: ${error.message}`);
      user = data.user;
      created.push(u.email);
    }
    const { error } = await admin
      .from("user_roles")
      .upsert({ user_id: user.id, role_code: u.role }, { onConflict: "user_id,role_code", ignoreDuplicates: true });
    if (error) throw new Error(`${u.email} (rol): ${error.message}`);
    console.log(`✓ ${u.email} → ${u.role}`);
  }
  if (created.length) {
    console.log(`\nContraseña de los usuarios nuevos (${created.length}): ${password}`);
    console.log("Guárdala en tu gestor de contraseñas; no se vuelve a mostrar.\n");
  }
}

async function setupLogo() {
  const { data: theme, error } = await admin.from("theme_settings").select("logo_url").eq("id", 1).single();
  if (error) throw error;
  if (theme.logo_url) {
    console.log("✓ Ya hay un logo configurado; no se toca.");
    return;
  }
  const file = await readFile(path.join("supabase", "seed-assets", "logo.png"));
  const key = `brand/logo-${Date.now()}.png`;
  const up = await admin.storage.from("public-assets").upload(key, file, { contentType: "image/png", upsert: false });
  if (up.error) throw up.error;
  const publicUrl = admin.storage.from("public-assets").getPublicUrl(key).data.publicUrl;
  const upd = await admin.from("theme_settings").update({ logo_url: publicUrl }).eq("id", 1);
  if (upd.error) throw upd.error;
  console.log(`✓ Logo subido: ${publicUrl}`);
}

async function main() {
  console.log(`Proyecto: ${new URL(url!).host}\n`);
  await setupUsers();
  await setupLogo();
  console.log("\nListo.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
