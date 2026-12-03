"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, UserRound } from "lucide-react";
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
import { useDebounced } from "@/hooks/use-debounced";
import { formatPhone } from "@/lib/format/phone";
import { searchCustomers } from "./queries";
import type { TicketCustomer } from "./store";

/** Elegir un cliente registrado o escribir uno nuevo (se registra al facturar si trae teléfono). */
export function CustomerDialog({
  open,
  initial,
  onClose,
  onPick,
}: {
  open: boolean;
  initial: TicketCustomer | null;
  onClose: () => void;
  onPick: (c: TicketCustomer | null) => void;
}) {
  const [q, setQ] = useState("");
  const [form, setForm] = useState({
    name: initial?.id ? "" : (initial?.name ?? ""),
    phone: initial?.id ? "" : (initial?.phone ?? ""),
    rnc: initial?.id ? "" : (initial?.rnc ?? ""),
  });
  const term = useDebounced(q, 250);
  const { data, isFetching } = useQuery({
    queryKey: ["pos-customers", term],
    queryFn: () => searchCustomers(term),
    enabled: open && term.trim().length >= 2,
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cliente</DialogTitle>
          <DialogDescription>Busca por nombre, teléfono o RNC, o escribe uno nuevo.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="cust-q">Buscar cliente registrado</Label>
          <div className="relative">
            <Input
              id="cust-q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="h-11"
              placeholder="Nombre, teléfono o RNC"
              autoFocus
            />
            {isFetching && (
              <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
            )}
          </div>
          {data && data.length > 0 && (
            <ul className="mt-1 divide-y rounded-lg border">
              {data.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center gap-3 p-3 text-left text-sm hover:bg-accent"
                    onClick={() => {
                      onPick({
                        id: c.id,
                        name: c.full_name,
                        phone: c.phone,
                        rnc: c.rnc ?? "",
                        wholesale: c.customer_type === "wholesale",
                      });
                      onClose();
                    }}
                  >
                    <UserRound className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{c.full_name}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatPhone(c.phone)}
                        {c.rnc ? ` · RNC ${c.rnc}` : ""}
                      </span>
                    </span>
                    {c.customer_type === "wholesale" && <Badge variant="secondary">Mayorista</Badge>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {data && data.length === 0 && <p className="text-sm text-muted-foreground">No hay coincidencias.</p>}
        </div>

        <form
          id="cust-form"
          className="grid gap-3 border-t pt-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!form.name.trim()) return;
            onPick({
              id: null,
              name: form.name.trim(),
              phone: form.phone.trim(),
              rnc: form.rnc.trim(),
              wholesale: false,
            });
            onClose();
          }}
        >
          <p className="text-sm font-medium sm:col-span-2">Cliente nuevo</p>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="cust-name">Nombre</Label>
            <Input
              id="cust-name"
              className="h-11"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cust-phone">Teléfono</Label>
            <Input
              id="cust-phone"
              type="tel"
              className="h-11"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cust-rnc">RNC o cédula (opcional)</Label>
            <Input
              id="cust-rnc"
              className="h-11"
              value={form.rnc}
              onChange={(e) => setForm((f) => ({ ...f, rnc: e.target.value }))}
            />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Con teléfono, el cliente queda registrado al facturar (necesario para ventas a crédito).
          </p>
        </form>
        <DialogFooter className="gap-2">
          <Button
            variant="ghost"
            className="min-h-11"
            onClick={() => {
              onPick(null);
              onClose();
            }}
          >
            Consumidor final
          </Button>
          <Button type="submit" form="cust-form" className="min-h-11" disabled={!form.name.trim()}>
            Usar este cliente
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
