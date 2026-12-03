/**
 * Roles y permisos compartidos entre servidor y cliente. Solo sirven para
 * decidir qué mostrar; la base de datos (RLS) es quien autoriza de verdad.
 */
export const ROLE_LEVELS = {
  customer: 10,
  wholesale: 20,
  cashier: 30,
  admin: 40,
  owner: 50,
} as const;

export type RoleCode = keyof typeof ROLE_LEVELS;

export const ROLE_LABELS: Record<RoleCode, string> = {
  customer: "Cliente",
  wholesale: "Mayorista",
  cashier: "Vendedor / cajero",
  admin: "Administrador",
  owner: "Propietario",
};

export type PermissionCode =
  | "usar_pos"
  | "gestionar_pedidos"
  | "dar_descuentos"
  | "anular_facturas"
  | "editar_precios"
  | "ver_costos"
  | "gestionar_productos"
  | "gestionar_inventario"
  | "gestionar_usuarios"
  | "gestionar_tienda"
  | "ver_reportes"
  | "gestionar_clientes";

export type Access = {
  userId: string | null;
  email: string | null;
  level: number;
  roles: RoleCode[];
  permissions: PermissionCode[];
  active: boolean;
};

export const ANONYMOUS: Access = {
  userId: null,
  email: null,
  level: 0,
  roles: [],
  permissions: [],
  active: false,
};

export const isStaff = (a: Access) => a.active && a.level >= ROLE_LEVELS.cashier;
export const isAdmin = (a: Access) => a.active && a.level >= ROLE_LEVELS.admin;
export const isOwner = (a: Access) => a.active && a.level >= ROLE_LEVELS.owner;
export const can = (a: Access, p: PermissionCode) => a.active && a.permissions.includes(p);

/** Roles que la persona puede asignar (el propietario, todos; el admin, no admin). */
export function assignableRoles(a: Access): RoleCode[] {
  if (isOwner(a)) return ["customer", "wholesale", "cashier", "admin", "owner"];
  if (can(a, "gestionar_usuarios")) return ["customer", "wholesale", "cashier"];
  return [];
}
