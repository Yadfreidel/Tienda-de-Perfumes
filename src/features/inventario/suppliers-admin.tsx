"use client";

import { useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { saveSupplier } from "./actions";
import { fetchSuppliers } from "./queries";
import type { SupplierInput } from "./schemas";

type Supplier = Awaited<ReturnType<typeof fetchSuppliers>>[number];

const EMPTY: SupplierInput = {
  name: "",
  contact_name: "",
  phone: "",
  email: "",
  country: "",
  currency_code: "USD",
  payment_terms: "",
  notes: "",
  active: true,
};

function toInput(s: Supplier): SupplierInput {
  return {
    id: s.id,
    name: s.name,
    contact_name: s.contact_name ?? "",
    phone: s.phone ?? "",
    email: s.email ?? "",
    country: s.country ?? "",
    currency_code: s.currency_code,
    payment_terms: s.payment_terms ?? "",
    notes: s.notes ?? "",
    active: s.active,
  };
}

function SupplierDialog({ initial, onClose }: { initial: SupplierInput; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initial);
  const [pending, start] = useTransition();
  const set = (k: keyof SupplierInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{form.id ? "Editar suplidor" : "Nuevo suplidor"}</DialogTitle>
          <DialogDescription>La moneda es la que usa normalmente al facturarte.</DialogDescription>
        </DialogHeader>
        <form
          id="supplier-form"
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await saveSupplier(form);
              if (!r.ok) {
                toast.error(r.error);
                return;
              }
              toast.success("Suplidor guardado");
              await queryClient.invalidateQueries({ queryKey: ["suppliers"] });
              onClose();
            });
          }}
        >
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="sup-name">Nombre</Label>
            <Input id="sup-name" required value={form.name} onChange={set("name")} className="h-11" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sup-contact">Contacto</Label>
            <Input id="sup-contact" value={form.contact_name ?? ""} onChange={set("contact_name")} className="h-11" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sup-phone">Teléfono / WhatsApp</Label>
            <Input id="sup-phone" type="tel" value={form.phone ?? ""} onChange={set("phone")} className="h-11" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sup-email">Correo</Label>
            <Input id="sup-email" type="email" value={form.email ?? ""} onChange={set("email")} className="h-11" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sup-country">País</Label>
            <Input id="sup-country" value={form.country ?? ""} onChange={set("country")} className="h-11" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sup-currency">Moneda</Label>
            <Input
              id="sup-currency"
              value={form.currency_code}
              onChange={(e) => setForm((f) => ({ ...f, currency_code: e.target.value.toUpperCase().slice(0, 3) }))}
              className="h-11 uppercase"
              placeholder="USD"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sup-terms">Condiciones de pago</Label>
            <Input id="sup-terms" value={form.payment_terms ?? ""} onChange={set("payment_terms")} className="h-11" />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="sup-notes">Notas</Label>
            <Textarea id="sup-notes" value={form.notes ?? ""} onChange={set("notes")} />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2">
            <Switch checked={form.active} onCheckedChange={(active) => setForm((f) => ({ ...f, active }))} />
            Activo (aparece al crear compras)
          </label>
        </form>
        <DialogFooter>
          <Button variant="ghost" className="min-h-11" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="supplier-form" className="min-h-11" disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />} Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SuppliersAdmin() {
  const [editing, setEditing] = useState<SupplierInput | null>(null);
  const { data, isLoading, error } = useQuery({ queryKey: ["suppliers"], queryFn: () => fetchSuppliers() });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button className="min-h-11 gap-2" onClick={() => setEditing(EMPTY)}>
          <Plus className="size-4" /> Nuevo suplidor
        </Button>
      </div>
      {error && <p className="text-destructive">{(error as Error).message}</p>}
      {isLoading && <Skeleton className="h-40 rounded-xl" />}
      {data?.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">Aún no hay suplidores.</p>
      )}
      <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {data?.map((s) => (
          <li key={s.id} className="flex items-start gap-3 rounded-xl border bg-card p-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {s.name}{" "}
                {!s.active && (
                  <Badge variant="outline" className="ml-1">
                    Inactivo
                  </Badge>
                )}
              </p>
              <p className="text-sm text-muted-foreground">
                {[s.country, s.currency_code, s.contact_name].filter(Boolean).join(" · ")}
              </p>
              {s.phone && <p className="text-sm">{s.phone}</p>}
              {s.payment_terms && <p className="mt-1 text-xs text-muted-foreground">{s.payment_terms}</p>}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label={`Editar ${s.name}`}
              onClick={() => setEditing(toInput(s))}
            >
              <Pencil className="size-4" />
            </Button>
          </li>
        ))}
      </ul>
      {editing && <SupplierDialog initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
