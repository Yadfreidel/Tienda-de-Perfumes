"use client";

import { useState, useTransition } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Search, ShieldCheck, Trash2, UserCog } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { usePanel } from "@/features/panel/panel-providers";
import { formatDateTime } from "@/lib/format/datetime";
import {
  assignableRoles,
  isOwner,
  ROLE_LABELS,
  ROLE_LEVELS,
  type PermissionCode,
  type RoleCode,
} from "@/lib/permissions/access";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { createUser, deleteUser, setUserActive, setUserPermission, setUserRole, type Result } from "./actions";

const PAGE = 25;

type UserRow = {
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  active: boolean;
  created_at: string;
  roles: RoleCode[];
  permissions: PermissionCode[];
};

async function fetchUsers(search: string, page: number) {
  let q = getBrowserSupabase()
    .from("profiles")
    .select(
      "id, email, full_name, phone, active, created_at, user_roles!user_roles_user_id_fkey(role_code), user_permissions!user_permissions_user_id_fkey(permission_code)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false });
  const s = search.trim().replace(/[,()%*\\]/g, " ");
  if (s) q = q.or(`email.ilike.*${s}*,full_name.ilike.*${s}*,phone.ilike.*${s}*`);
  const from = (page - 1) * PAGE;
  const { data, error, count } = await q.range(from, from + PAGE - 1);
  if (error) throw error;
  const rows: UserRow[] = data.map((u) => ({
    id: u.id,
    email: u.email,
    full_name: u.full_name,
    phone: u.phone,
    active: u.active,
    created_at: u.created_at,
    roles: u.user_roles.map((r) => r.role_code as RoleCode),
    permissions: u.user_permissions.map((p) => p.permission_code as PermissionCode),
  }));
  return { rows, total: count ?? 0 };
}

const topRole = (roles: RoleCode[]) =>
  roles.reduce<RoleCode>((best, r) => (ROLE_LEVELS[r] > ROLE_LEVELS[best] ? r : best), "customer");

export function UsersAdmin() {
  const { access } = usePanel();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["users", search, page],
    queryFn: () => fetchUsers(search, page),
    placeholderData: keepPreviousData,
  });
  const selected = data?.rows.find((u) => u.id === selectedId) ?? null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["users"] });
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
        <div className="relative sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-11 pl-9"
            placeholder="Nombre, correo o teléfono"
            aria-label="Buscar usuarios"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <Button className="min-h-11 gap-2" onClick={() => setCreating(true)}>
          <Plus className="size-4" /> Nuevo usuario
        </Button>
      </div>

      {error && <p className="text-destructive">{(error as Error).message}</p>}
      {isLoading && <Skeleton className="h-64 rounded-xl" />}

      <ul className="grid gap-2">
        {data?.rows.map((u) => (
          <li key={u.id}>
            <button
              type="button"
              onClick={() => setSelectedId(u.id)}
              className="flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left hover:border-primary/40"
            >
              <UserCog className="size-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{u.full_name ?? u.email}</p>
                <p className="truncate text-xs text-muted-foreground">{u.email}</p>
              </div>
              {!u.active && <Badge variant="outline">Inactivo</Badge>}
              <Badge variant={ROLE_LEVELS[topRole(u.roles)] >= 40 ? "default" : "secondary"}>
                {ROLE_LABELS[topRole(u.roles)]}
              </Badge>
            </button>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" className="min-h-11" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            {page} / {pages}
          </span>
          <Button variant="outline" className="min-h-11" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            Siguiente
          </Button>
        </div>
      )}

      <UserSheet
        user={selected}
        onClose={() => setSelectedId(null)}
        onChanged={refresh}
        canDeleteAdmins={isOwner(access)}
      />
      <CreateUserDialog
        open={creating}
        onOpenChange={setCreating}
        roles={assignableRoles(access)}
        onCreated={refresh}
      />
    </div>
  );
}

function useRun(onDone: () => void) {
  const [pending, start] = useTransition();
  return {
    pending,
    run: (fn: () => Promise<Result>, success: string) =>
      start(async () => {
        const r = await fn();
        if (r.ok) {
          toast.success(success);
          onDone();
        } else toast.error(r.error);
      }),
  };
}

function UserSheet({
  user,
  onClose,
  onChanged,
  canDeleteAdmins,
}: {
  user: UserRow | null;
  onClose: () => void;
  onChanged: () => void;
  canDeleteAdmins: boolean;
}) {
  const { access } = usePanel();
  const { pending, run } = useRun(onChanged);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const roles = assignableRoles(access);

  const permissions = useQuery({
    queryKey: ["permissions"],
    queryFn: async () => {
      const { data, error } = await getBrowserSupabase().from("permissions").select("code, name").order("name");
      if (error) throw error;
      return data;
    },
  });
  const activity = useQuery({
    queryKey: ["user-activity", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await getBrowserSupabase()
        .from("audit_log")
        .select("id, occurred_at, action, table_name, record_id")
        .eq("actor_id", user!.id)
        .order("occurred_at", { ascending: false })
        .limit(15);
      if (error) throw error;
      return data;
    },
  });

  const level = user ? Math.max(...user.roles.map((r) => ROLE_LEVELS[r]), 0) : 0;
  const isSelf = user?.id === access.userId;
  const protectedUser = level >= ROLE_LEVELS.admin && !isOwner(access);

  return (
    <Sheet open={Boolean(user)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-lg">
        {user && (
          <>
            <SheetHeader className="border-b p-4">
              <SheetTitle>{user.full_name ?? user.email}</SheetTitle>
              <SheetDescription>
                {user.email} {user.phone ? `· ${user.phone}` : ""} · desde {formatDateTime(user.created_at)}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-6 p-4">
              {protectedUser && (
                <p className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm">
                  <ShieldCheck className="size-4" /> Solo el propietario puede modificar administradores.
                </p>
              )}

              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">Roles</h3>
                {(Object.keys(ROLE_LABELS) as RoleCode[]).map((r) => (
                  <label
                    key={r}
                    className="flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 text-sm"
                  >
                    {ROLE_LABELS[r]}
                    <Switch
                      checked={user.roles.includes(r)}
                      disabled={pending || protectedUser || !roles.includes(r) || r === "customer"}
                      onCheckedChange={(v) => run(() => setUserRole(user.id, r, v), v ? "Rol asignado" : "Rol quitado")}
                      aria-label={`Rol ${ROLE_LABELS[r]}`}
                    />
                  </label>
                ))}
              </section>

              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">Permisos adicionales</h3>
                <p className="text-xs text-muted-foreground">
                  Se suman a los del rol. Ej.: un cajero con permiso de dar descuentos.
                </p>
                {permissions.data?.map((p) => (
                  <label
                    key={p.code}
                    className="flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 text-sm"
                  >
                    {p.name}
                    <Switch
                      checked={user.permissions.includes(p.code as PermissionCode)}
                      disabled={pending || protectedUser}
                      onCheckedChange={(v) =>
                        run(
                          () => setUserPermission(user.id, p.code as PermissionCode, v),
                          v ? "Permiso otorgado" : "Permiso quitado",
                        )
                      }
                      aria-label={`Permiso ${p.name}`}
                    />
                  </label>
                ))}
              </section>

              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">Actividad reciente</h3>
                {activity.data?.length === 0 && (
                  <p className="text-xs text-muted-foreground">Sin actividad registrada.</p>
                )}
                <ul className="grid gap-1 text-xs text-muted-foreground">
                  {activity.data?.map((a) => (
                    <li key={a.id}>
                      {formatDateTime(a.occurred_at)} · {a.action} en {a.table_name}
                    </li>
                  ))}
                </ul>
              </section>

              <section className="flex flex-col gap-2 border-t pt-4">
                <label className="flex min-h-11 items-center justify-between gap-2 text-sm">
                  Cuenta activa (puede ingresar)
                  <Switch
                    checked={user.active}
                    disabled={pending || isSelf || protectedUser}
                    onCheckedChange={(v) =>
                      run(() => setUserActive(user.id, v), v ? "Usuario activado" : "Usuario desactivado")
                    }
                  />
                </label>
                {!isSelf && (level < ROLE_LEVELS.admin || canDeleteAdmins) && (
                  <Button
                    variant="destructive"
                    className="min-h-11 gap-2"
                    disabled={pending}
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="size-4" /> Eliminar usuario
                  </Button>
                )}
              </section>
            </div>

            <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>¿Eliminar a {user.full_name ?? user.email}?</DialogTitle>
                  <DialogDescription>
                    Se borra su cuenta de acceso. Sus pedidos se conservan sin vínculo a la cuenta. Si solo quieres
                    impedir que entre, desactívalo en su lugar.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                    Cancelar
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={pending}
                    onClick={() => {
                      setConfirmDelete(false);
                      run(() => deleteUser(user.id), "Usuario eliminado");
                      onClose();
                    }}
                  >
                    Eliminar
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function CreateUserDialog({
  open,
  onOpenChange,
  roles,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  roles: RoleCode[];
  onCreated: () => void;
}) {
  const [role, setRole] = useState<RoleCode>("cashier");
  const [pending, start] = useTransition();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo usuario</DialogTitle>
          <DialogDescription>Entrégale la contraseña en persona; podrá cambiarla en “Mi cuenta”.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await createUser({
                full_name: f.get("full_name"),
                email: f.get("email"),
                phone: f.get("phone"),
                password: f.get("password"),
                role,
              });
              if (r.ok) {
                toast.success("Usuario creado");
                onCreated();
                onOpenChange(false);
              } else toast.error(r.error);
            });
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="nu-name">Nombre</Label>
            <Input id="nu-name" name="full_name" className="h-11" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="nu-email">Correo</Label>
            <Input id="nu-email" name="email" type="email" className="h-11" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="nu-phone">Teléfono</Label>
            <Input id="nu-phone" name="phone" type="tel" className="h-11" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="nu-pass">Contraseña temporal (mín. 8)</Label>
            <Input
              id="nu-pass"
              name="password"
              type="text"
              minLength={8}
              className="h-11"
              required
              autoComplete="off"
            />
          </div>
          <div className="grid gap-2">
            <Label>Rol</Label>
            <Select value={role} onValueChange={(v) => setRole(v as RoleCode)}>
              <SelectTrigger className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="submit" className="min-h-11" disabled={pending}>
              {pending && <Loader2 className="size-4 animate-spin" />} Crear usuario
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
