"use server";

/**
 * Gestión de usuarios. Roles y permisos se escriben con la sesión del usuario,
 * así RLS decide (solo el propietario toca administradores). La llave de
 * servidor se usa únicamente para lo que vive en Auth: crear, bloquear y
 * eliminar cuentas, y siempre después de verificar el permiso aquí.
 */
import { z } from "zod";
import {
  assignableRoles,
  can,
  isOwner,
  ROLE_LEVELS,
  type PermissionCode,
  type RoleCode,
} from "@/lib/permissions/access";
import { getAccess } from "@/lib/permissions/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export type Result = { ok: true } | { ok: false; error: string };

const ROLE = z.enum(["customer", "wholesale", "cashier", "admin", "owner"]);
const DENIED: Result = { ok: false, error: "No tienes permiso para esta acción" };

async function canManage() {
  const access = await getAccess();
  return { access, allowed: isOwner(access) || can(access, "gestionar_usuarios") };
}

async function targetLevel(userId: string): Promise<number> {
  const supabase = await getServerSupabase();
  const { data } = await supabase.rpc("user_level", { p_user_id: userId });
  return Number(data ?? 0);
}

function rlsMessage(message: string): string {
  if (/propietario/.test(message)) return message;
  if (/row-level|permission|42501/i.test(message)) return "No tienes permiso para esta acción";
  return message;
}

const createSchema = z.object({
  full_name: z.string().trim().min(2, "Nombre requerido").max(120),
  email: z.email("Correo inválido"),
  phone: z.string().trim().max(20).optional(),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres").max(72),
  role: ROLE,
});

export async function createUser(input: unknown): Promise<Result> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { access, allowed } = await canManage();
  if (!allowed || !assignableRoles(access).includes(parsed.data.role)) return DENIED;

  const admin = getAdminSupabase();
  const { data, error } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.full_name, phone: parsed.data.phone ?? "" },
  });
  if (error || !data.user) {
    return {
      ok: false,
      error: /already|exists|registered/i.test(error?.message ?? "")
        ? "Ya existe una cuenta con ese correo"
        : "No se pudo crear el usuario",
    };
  }

  if (parsed.data.role !== "customer") {
    const supabase = await getServerSupabase();
    const { error: roleError } = await supabase
      .from("user_roles")
      .insert({ user_id: data.user.id, role_code: parsed.data.role, granted_by: access.userId });
    if (roleError) {
      await admin.auth.admin.deleteUser(data.user.id);
      return { ok: false, error: rlsMessage(roleError.message) };
    }
  }
  return { ok: true };
}

export async function setUserRole(userId: string, role: RoleCode, enabled: boolean): Promise<Result> {
  if (!z.uuid().safeParse(userId).success || !ROLE.safeParse(role).success)
    return { ok: false, error: "Datos inválidos" };
  const { access, allowed } = await canManage();
  if (!allowed || !assignableRoles(access).includes(role)) return DENIED;
  if (userId === access.userId && !enabled && ROLE_LEVELS[role] >= ROLE_LEVELS.admin) {
    return { ok: false, error: "No puedes quitarte tu propio rol de administración" };
  }

  const supabase = await getServerSupabase();
  const { error, count } = enabled
    ? await supabase
        .from("user_roles")
        .upsert(
          { user_id: userId, role_code: role, granted_by: access.userId },
          { onConflict: "user_id,role_code", ignoreDuplicates: true, count: "exact" },
        )
    : await supabase.from("user_roles").delete({ count: "exact" }).eq("user_id", userId).eq("role_code", role);
  if (error) return { ok: false, error: rlsMessage(error.message) };
  if (!enabled && count === 0) return DENIED;
  return { ok: true };
}

export async function setUserPermission(userId: string, permission: PermissionCode, enabled: boolean): Promise<Result> {
  if (!z.uuid().safeParse(userId).success) return { ok: false, error: "Datos inválidos" };
  const { access, allowed } = await canManage();
  if (!allowed) return DENIED;
  const supabase = await getServerSupabase();
  const { error, count } = enabled
    ? await supabase
        .from("user_permissions")
        .upsert(
          { user_id: userId, permission_code: permission, granted_by: access.userId },
          { onConflict: "user_id,permission_code", ignoreDuplicates: true, count: "exact" },
        )
    : await supabase
        .from("user_permissions")
        .delete({ count: "exact" })
        .eq("user_id", userId)
        .eq("permission_code", permission);
  if (error) return { ok: false, error: rlsMessage(error.message) };
  if (!enabled && count === 0) return DENIED;
  return { ok: true };
}

export async function setUserActive(userId: string, active: boolean): Promise<Result> {
  if (!z.uuid().safeParse(userId).success) return { ok: false, error: "Datos inválidos" };
  const { allowed } = await canManage();
  if (!allowed) return DENIED;

  const supabase = await getServerSupabase();
  // El trigger guard_profile_update valida quién puede (des)activar a quién.
  const { error, count } = await supabase.from("profiles").update({ active }, { count: "exact" }).eq("id", userId);
  if (error) return { ok: false, error: rlsMessage(error.message) };
  if (count === 0) return DENIED;

  // Además se bloquea el inicio de sesión en Auth.
  await getAdminSupabase().auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
  return { ok: true };
}

export async function deleteUser(userId: string): Promise<Result> {
  if (!z.uuid().safeParse(userId).success) return { ok: false, error: "Datos inválidos" };
  const { access, allowed } = await canManage();
  if (!allowed) return DENIED;
  if (userId === access.userId) return { ok: false, error: "No puedes eliminar tu propia cuenta" };
  const level = await targetLevel(userId);
  if (level >= ROLE_LEVELS.admin && !isOwner(access))
    return { ok: false, error: "Solo el propietario puede eliminar administradores" };

  const { error } = await getAdminSupabase().auth.admin.deleteUser(userId);
  if (error) {
    return {
      ok: false,
      error: /propietario/.test(error.message)
        ? "Debe existir al menos un propietario"
        : "No se pudo eliminar el usuario",
    };
  }
  return { ok: true };
}
