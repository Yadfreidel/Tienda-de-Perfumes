"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { saveBrand, saveCategory, type NamedRow } from "./actions";

const CONFIG = {
  brands: { title: "Marcas", save: saveBrand, singular: "marca" },
  categories: { title: "Categorías", save: saveCategory, singular: "categoría" },
} as const;

/** Lista editable de marcas o categorías. Nada se borra: se desactiva. */
export function NamedList({ kind }: { kind: keyof typeof CONFIG }) {
  const cfg = CONFIG[kind];
  const queryClient = useQueryClient();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [newName, setNewName] = useState("");
  const [failure, setFailure] = useState<{ id?: string; message: string } | null>(null);
  const [refreshWarning, setRefreshWarning] = useState<string | null>(null);
  const saving = useRef(false);
  const errorId = useId();
  const listKey = ["named", kind] as const;

  const { data, isLoading, isError } = useQuery({
    queryKey: listKey,
    queryFn: async (): Promise<NamedRow[]> => {
      const q =
        kind === "brands"
          ? getBrowserSupabase().from("brands").select("id, name, active").order("name")
          : getBrowserSupabase()
              .from("categories")
              .select("id, name, active, sort_order")
              .order("sort_order")
              .order("name");
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });

  function run(input: Partial<NamedRow> & { name: string }, done?: () => void) {
    if (saving.current) return;
    saving.current = true;
    setFailure(null);
    setRefreshWarning(null);
    start(async () => {
      try {
        const result = await cfg.save(input);
        if (!result.ok) {
          setFailure({ id: input.id, message: result.error });
          return;
        }
        const saved = result.data;
        done?.();
        queryClient.setQueryData<NamedRow[]>(listKey, (rows = []) =>
          [...rows.filter((row) => row.id !== saved.id), saved].sort(
            (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name, "es"),
          ),
        );
        toast.success("Guardado");
        const refreshed = await Promise.allSettled([
          queryClient.invalidateQueries({ queryKey: listKey }, { throwOnError: true }),
          queryClient.invalidateQueries({ queryKey: ["catalog-options"] }, { throwOnError: true }),
        ]);
        if (result.cacheWarning || refreshed.some((entry) => entry.status === "rejected")) {
          setRefreshWarning("El registro se guardó. Algunas vistas pueden tardar en mostrar el cambio.");
        }
      } catch {
        setFailure({
          id: input.id,
          message: "No se pudo confirmar el guardado. Recarga la lista antes de reintentar.",
        });
      } finally {
        saving.current = false;
      }
    });
  }

  const addError = failure && !failure.id ? failure.message : null;

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <h2 className="font-heading text-lg">{cfg.title}</h2>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (newName.trim()) run({ name: newName.trim(), active: true }, () => setNewName(""));
        }}
      >
        <Input
          value={newName}
          onChange={(e) => {
            setNewName(e.target.value);
            if (addError) setFailure(null);
          }}
          placeholder={`Nueva ${cfg.singular}`}
          aria-label={`Nueva ${cfg.singular}`}
          aria-invalid={Boolean(addError)}
          aria-describedby={addError ? errorId : undefined}
          disabled={pending}
          maxLength={80}
          className="h-11"
        />
        <Button type="submit" className="min-h-11 gap-1" disabled={pending || !newName.trim()}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}
          {pending ? "Guardando…" : "Agregar"}
        </Button>
      </form>
      {addError && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {addError}
        </p>
      )}
      {refreshWarning && (
        <p role="status" className="text-sm text-muted-foreground">
          {refreshWarning}
        </p>
      )}
      {isLoading && <Skeleton className="h-40" />}
      {isError && !data && (
        <p role="alert" className="text-sm text-destructive">
          No se pudo cargar la lista. Recarga la página.
        </p>
      )}
      <ul className="divide-y">
        {data?.map((row) => (
          <li key={row.id} className="min-h-12 py-1">
            {editing === row.id ? (
              <form
                className="flex flex-1 gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  run({ ...row, name }, () => setEditing(null));
                }}
              >
                <Input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (failure?.id === row.id) setFailure(null);
                  }}
                  className="h-11"
                  autoFocus
                  aria-label="Nombre"
                  aria-invalid={failure?.id === row.id}
                  aria-describedby={failure?.id === row.id ? errorId : undefined}
                  disabled={pending}
                  maxLength={80}
                />
                <Button type="submit" size="icon" className="size-11" aria-label="Guardar" disabled={pending}>
                  <Check className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label="Cancelar"
                  disabled={pending}
                  onClick={() => setEditing(null)}
                >
                  <X className="size-4" />
                </Button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <span className={row.active ? "flex-1" : "flex-1 text-muted-foreground line-through"}>{row.name}</span>
                <Switch
                  checked={row.active}
                  disabled={pending}
                  onCheckedChange={(active) => run({ ...row, active })}
                  aria-label={`${row.active ? "Desactivar" : "Activar"} ${row.name}`}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label={`Editar ${row.name}`}
                  disabled={pending}
                  onClick={() => {
                    setEditing(row.id);
                    setName(row.name);
                  }}
                >
                  <Pencil className="size-4" />
                </Button>
              </div>
            )}
            {failure?.id === row.id && (
              <p id={errorId} role="alert" className="pb-2 text-sm text-destructive">
                {failure.message}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
