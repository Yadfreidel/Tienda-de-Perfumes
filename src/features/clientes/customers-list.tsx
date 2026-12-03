"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePanel } from "@/features/panel/panel-providers";
import { useDebounced } from "@/hooks/use-debounced";
import { formatMoney } from "@/lib/format/money";
import { formatPhone } from "@/lib/format/phone";
import { CUSTOMERS_PAGE, fetchCustomers, type CustomerFilter } from "./queries";

export function CustomersList() {
  const { currencySymbol } = usePanel();
  const [filter, setFilter] = useState<CustomerFilter>("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebounced(q, 300);
  const { data, isLoading, error } = useQuery({
    queryKey: ["customers", filter, search, page],
    queryFn: () => fetchCustomers({ filter, search, page }),
    placeholderData: keepPreviousData,
  });
  const money = (v: number) => formatMoney(v, currencySymbol);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Tabs
          value={filter}
          onValueChange={(v) => {
            setFilter(v as CustomerFilter);
            setPage(1);
          }}
        >
          <TabsList>
            <TabsTrigger value="all">Todos</TabsTrigger>
            <TabsTrigger value="wholesale">Mayoristas</TabsTrigger>
            <TabsTrigger value="balance">Con saldo</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative sm:ml-auto sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Nombre, negocio, teléfono o RNC"
            className="h-11 pl-9"
            aria-label="Buscar clientes"
          />
        </div>
      </div>

      {error && <p className="text-destructive">{(error as Error).message}</p>}
      {isLoading && <Skeleton className="h-60 rounded-xl" />}
      {data?.rows.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No hay clientes.</p>
      )}
      <ul className="grid gap-2">
        {data?.rows.map((c) => {
          const rec = data.receivables.get(c.id);
          return (
            <li key={c.id}>
              <Link
                href={`/clientes/${c.id}`}
                className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-card p-3 text-sm hover:bg-accent"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.business_name || c.full_name}</span>
                  {c.business_name && (
                    <span className="block truncate text-xs text-muted-foreground">{c.full_name}</span>
                  )}
                </span>
                {c.customer_type === "wholesale" && <Badge variant="secondary">Mayorista</Badge>}
                <span className="text-muted-foreground">{formatPhone(c.phone)}</span>
                {rec && rec.balance > 0 ? (
                  <span className="w-full text-right tabular-nums sm:w-40">
                    <span className="font-semibold">{money(rec.balance)}</span>
                    {rec.overdue > 0 && (
                      <span className="block text-xs text-destructive">Vencido {money(rec.overdue)}</span>
                    )}
                  </span>
                ) : (
                  <span className="w-full text-right text-xs text-muted-foreground sm:w-40">Sin saldo</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {data && data.total > CUSTOMERS_PAGE && (
        <div className="flex items-center justify-between">
          <Button variant="outline" className="min-h-11" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            Página {page} de {Math.ceil(data.total / CUSTOMERS_PAGE)}
          </span>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={page * CUSTOMERS_PAGE >= data.total}
            onClick={() => setPage((p) => p + 1)}
          >
            Siguiente
          </Button>
        </div>
      )}
    </div>
  );
}
