import "server-only";

import { forbidden, redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { getServerSupabase } from "@/lib/supabase/server";
import { ANONYMOUS, can, isStaff, type Access, type PermissionCode, type RoleCode } from "./access";

/** Acceso del usuario de esta petición (lee la sesión: usar dentro de Suspense). */
export async function getAccess(): Promise<Access> {
  if (!isSupabaseConfigured) return ANONYMOUS;
  const supabase = await getServerSupabase();
  const { data: claims } = await supabase.auth.getClaims();
  const sub = claims?.claims?.sub;
  if (!sub) return ANONYMOUS;

  const { data, error } = await supabase.rpc("my_access");
  if (error || !data) return { ...ANONYMOUS, userId: sub };
  const a = data as unknown as { level: number; roles: RoleCode[]; permissions: PermissionCode[]; active: boolean };
  return {
    userId: sub,
    email: (claims?.claims?.email as string | undefined) ?? null,
    level: a.level,
    roles: a.roles,
    permissions: a.permissions,
    active: a.active,
  };
}

/** Exige sesión; si no hay, manda a ingresar. */
export async function requireUser(next: string): Promise<Access> {
  const access = await getAccess();
  if (!access.userId) redirect(`/ingresar?next=${encodeURIComponent(next)}`);
  return access;
}

/** Exige personal interno activo. */
export async function requireStaff(next = "/panel"): Promise<Access> {
  const access = await requireUser(next);
  if (!isStaff(access)) forbidden();
  return access;
}

/** Exige un permiso fino. */
export async function requirePermission(permission: PermissionCode, next = "/panel"): Promise<Access> {
  const access = await requireUser(next);
  if (!can(access, permission)) forbidden();
  return access;
}

/** Exige todos los permisos indicados. */
export async function requirePermissions(permissions: PermissionCode[], next = "/panel"): Promise<Access> {
  const access = await requireUser(next);
  if (!permissions.every((p) => can(access, p))) forbidden();
  return access;
}

/** Exige al menos uno de los permisos indicados. */
export async function requireAnyPermission(permissions: PermissionCode[], next = "/panel"): Promise<Access> {
  const access = await requireUser(next);
  if (!permissions.some((p) => can(access, p))) forbidden();
  return access;
}
