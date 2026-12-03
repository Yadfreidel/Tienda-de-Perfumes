"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePanel } from "@/features/panel/panel-providers";
import { useDebounced } from "@/hooks/use-debounced";
import { formatDateTime } from "@/lib/format/datetime";
import { formatMoney } from "@/lib/format/money";
import { InvoiceStatusBadge } from "./invoice-status";
import { fetchInvoices, POS_PAGE, type InvoiceFilter } from "./queries";

export function InvoicesList({ sessionId }: { sessionId: string | null }) {
  const { currencySymbol } = usePanel();
  const [filter, setFilter] = useState<InvoiceFilter>(sessionId ? "session" : "all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebounced(q, 300);
  const { data, isLoading, error } = useQuery({
    queryKey: ["invoices", filter, search, page, sessionId],
    queryFn: () => fetchInvoices({ filter, search, page, sessionId: sessionId ?? undefined }),
    placeholderData: keepPreviousData,
  });
  const money = (v: number | string) => formatMoney(v, currencySymbol);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Tabs
          value={filter}
          onValueChange={(v) => {
            setFilter(v as InvoiceFilter);
            setPage(1);
          }}
        >
          <TabsList>
            <TabsTrigger value="all">Todas</TabsTrigger>
            <TabsTrigger value="balance">Con saldo</TabsTrigger>
            <TabsTrigger value="voided">Anuladas</TabsTrigger>
            {sessionId && <TabsTrigger value="session">Esta caja</TabsTrigger>}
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
            placeholder="Número, cliente o teléfono"
            className="h-11 pl-9"
            aria-label="Buscar facturas"
          />
        </div>
      </div>

      {error && <p className="text-destructive">{(error as Error).message}</p>}
      {isLoading && <Skeleton className="h-60 rounded-xl" />}
      {data?.rows.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">No hay facturas.</p>
      )}
      <ul className="grid gap-2">
        {data?.rows.map((i) => (
          <li key={i.id}>
            <Link
              href={`/pos/facturas/${i.id}`}
              className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-card p-3 text-sm hover:bg-accent"
            >
              <span className="font-medium">{i.code}</span>
              <InvoiceStatusBadge invoice={i} />
              <span className="min-w-0 flex-1 truncate">{i.customer_name}</span>
              <span className="text-muted-foreground">{formatDateTime(i.created_at)}</span>
              <span className="w-full text-right font-semibold tabular-nums sm:w-28">{money(i.total)}</span>
              {Number(i.balance) > 0 && (
                <span className="w-full text-right text-xs tabular-nums sm:w-auto">Saldo {money(i.balance)}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {data && data.total > POS_PAGE && (
        <div className="flex items-center justify-between">
          <Button variant="outline" className="min-h-11" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            Página {page} de {Math.ceil(data.total / POS_PAGE)}
          </span>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={page * POS_PAGE >= data.total}
            onClick={() => setPage((p) => p + 1)}
          >
            Siguiente
          </Button>
        </div>
      )}
    </div>
  );
}
