import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { UsersAdmin } from "@/features/usuarios/users-admin";
import { requirePermission } from "@/lib/permissions/server";

export const metadata: Metadata = { title: "Usuarios y permisos" };

async function Guard() {
  await requirePermission("gestionar_usuarios", "/admin/usuarios");
  return <UsersAdmin />;
}

export default function UsersPage() {
  return (
    <>
      <PageHeader
        title="Usuarios y permisos"
        description="Roles, permisos finos y acceso. Solo el propietario puede crear o quitar administradores."
      />
      <Suspense>
        <Guard />
      </Suspense>
    </>
  );
}
