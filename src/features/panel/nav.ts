import type { Access, PermissionCode } from "@/lib/permissions/access";
import { can, isOwner, isStaff } from "@/lib/permissions/access";

export type PanelNavIcon =
  | "home"
  | "orders"
  | "pos"
  | "cash"
  | "invoices"
  | "customers"
  | "applications"
  | "receivables"
  | "products"
  | "catalog"
  | "stock"
  | "purchases"
  | "suppliers"
  | "costs"
  | "import"
  | "waitlist"
  | "store"
  | "hours"
  | "theme"
  | "users";

export type PanelNavItem = {
  href: string;
  label: string;
  icon: PanelNavIcon;
  /** Permisos requeridos (todos). */
  permissions?: PermissionCode[];
  /** Basta con uno de estos permisos. */
  anyPermission?: PermissionCode[];
  /** Mostrar en el menú inferior del celular. */
  mobile?: boolean;
  /** Encabezado de grupo en el menú lateral. */
  group?: string;
};

export const PANEL_NAV: PanelNavItem[] = [
  { href: "/panel", label: "Inicio", icon: "home", mobile: true },
  {
    href: "/pedidos",
    label: "Pedidos",
    icon: "orders",
    permissions: ["gestionar_pedidos"],
    mobile: true,
    group: "Pedidos y ventas",
  },
  {
    href: "/pos",
    label: "Punto de venta",
    icon: "pos",
    permissions: ["usar_pos"],
    mobile: true,
    group: "Pedidos y ventas",
  },
  { href: "/pos/caja", label: "Caja", icon: "cash", permissions: ["usar_pos"], group: "Pedidos y ventas" },
  {
    href: "/pos/facturas",
    label: "Facturas",
    icon: "invoices",
    anyPermission: ["usar_pos", "ver_reportes"],
    group: "Pedidos y ventas",
  },
  {
    href: "/clientes",
    label: "Clientes",
    icon: "customers",
    anyPermission: ["gestionar_clientes", "usar_pos"],
    group: "Clientes y mayoreo",
  },
  {
    href: "/clientes/solicitudes",
    label: "Solicitudes mayoristas",
    icon: "applications",
    permissions: ["gestionar_clientes"],
    group: "Clientes y mayoreo",
  },
  {
    href: "/clientes/cuentas-por-cobrar",
    label: "Cuentas por cobrar",
    icon: "receivables",
    permissions: ["gestionar_clientes"],
    group: "Clientes y mayoreo",
  },
  {
    href: "/inventario/existencias",
    label: "Existencias",
    icon: "stock",
    anyPermission: ["gestionar_inventario", "usar_pos"],
    mobile: true,
    group: "Productos e inventario",
  },
  {
    href: "/inventario/productos",
    label: "Productos",
    icon: "products",
    permissions: ["gestionar_productos"],
    group: "Productos e inventario",
  },
  {
    href: "/inventario/compras",
    label: "Compras y contenedores",
    icon: "purchases",
    permissions: ["gestionar_inventario", "ver_costos"],
    group: "Productos e inventario",
  },
  {
    href: "/inventario/suplidores",
    label: "Suplidores",
    icon: "suppliers",
    permissions: ["gestionar_inventario"],
    group: "Productos e inventario",
  },
  {
    href: "/inventario/costos",
    label: "Historial de costos",
    icon: "costs",
    permissions: ["ver_costos"],
    group: "Productos e inventario",
  },
  {
    href: "/inventario/importar",
    label: "Importar inventario",
    icon: "import",
    permissions: ["gestionar_inventario", "gestionar_productos", "ver_costos"],
    group: "Productos e inventario",
  },
  {
    href: "/inventario/lista-espera",
    label: "Lista de espera",
    icon: "waitlist",
    anyPermission: ["gestionar_inventario", "gestionar_pedidos"],
    group: "Productos e inventario",
  },
  {
    href: "/inventario/catalogo",
    label: "Marcas y categorías",
    icon: "catalog",
    permissions: ["gestionar_productos"],
    group: "Productos e inventario",
  },
  {
    href: "/admin/tienda",
    label: "Datos de la tienda",
    icon: "store",
    permissions: ["gestionar_tienda"],
    group: "Configuración",
  },
  {
    href: "/admin/horario",
    label: "Horario",
    icon: "hours",
    permissions: ["gestionar_tienda"],
    group: "Configuración",
  },
  {
    href: "/admin/tema",
    label: "Marca y colores",
    icon: "theme",
    permissions: ["gestionar_tienda"],
    group: "Configuración",
  },
  {
    href: "/admin/usuarios",
    label: "Usuarios y permisos",
    icon: "users",
    permissions: ["gestionar_usuarios"],
    group: "Configuración",
  },
];

export function allowed(access: Access, item: Pick<PanelNavItem, "permissions" | "anyPermission">): boolean {
  if (isOwner(access)) return true;
  if (item.permissions && !item.permissions.every((p) => can(access, p))) return false;
  if (item.anyPermission && !item.anyPermission.some((p) => can(access, p))) return false;
  return true;
}

export function visibleNav(access: Access): PanelNavItem[] {
  if (!isStaff(access)) return [];
  return PANEL_NAV.filter((i) => allowed(access, i));
}
