"use client";

import { useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { saveBrand, saveCategory, type ActionResult } from "./actions";

type Row = { id: string; name: string; active: boolean; sort_order?: number };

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

  const { data, isLoading } = useQuery({
    queryKey: ["named", kind],
    queryFn: async (): Promise<Row[]> => {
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

  function run(input: Partial<Row> & { name: string }, done?: () => void) {
    start(async () => {
      const r: ActionResult = await cfg.save(input);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Guardado");
      await queryClient.invalidateQueries({ queryKey: ["named", kind] });
      queryClient.invalidateQueries({ queryKey: ["catalog-options"] });
      done?.();
    });
  }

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
          onChange={(e) => setNewName(e.target.value)}
          placeholder={`Nueva ${cfg.singular}`}
          aria-label={`Nueva ${cfg.singular}`}
          className="h-11"
        />
        <Button type="submit" className="min-h-11 gap-1" disabled={pending || !newName.trim()}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Agregar
        </Button>
      </form>
      {isLoading && <Skeleton className="h-40" />}
      <ul className="divide-y">
        {data?.map((row) => (
          <li key={row.id} className="flex min-h-12 items-center gap-2 py-1">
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
                  onChange={(e) => setName(e.target.value)}
                  className="h-11"
                  autoFocus
                  aria-label="Nombre"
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
                  onClick={() => setEditing(null)}
                >
                  <X className="size-4" />
                </Button>
              </form>
            ) : (
              <>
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
                  onClick={() => {
                    setEditing(row.id);
                    setName(row.name);
                  }}
                >
                  <Pencil className="size-4" />
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
