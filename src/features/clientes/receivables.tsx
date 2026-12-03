"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePanel } from "@/features/panel/panel-providers";
import { formatMoney } from "@/lib/format/money";
import { formatPhone } from "@/lib/format/phone";
import { agingTotals, fetchCustomerNames, fetchReceivables } from "./queries";
import { receivablesCsv } from "./csv";

async function load() {
  const rows = (await fetchReceivables()).filter((r) => r.balance > 0);
  const names = await fetchCustomerNames(rows.map((r) => r.customer_id));
  return { rows, names };
}

export function Receivables() {
  const { currencySymbol } = usePanel();
  const { data, isLoading, error } = useQuery({ queryKey: ["receivables"], queryFn: load });
  const money = (v: number) => formatMoney(v, currencySymbol);

  if (isLoading) return <Skeleton className="h-96 rounded-xl" />;
  if (error) return <p className="text-destructive">{(error as Error).message}</p>;
  if (!data) return null;
  const t = agingTotals(data.rows);
  const tiles = [
    { label: "Total por cobrar", value: t.balance, strong: true },
    { label: "Al día", value: t.current },
    { label: "1–30 días", value: t.d1_30 },
    { label: "31–60 días", value: t.d31_60 },
    { label: "61–90 días", value: t.d61_90 },
    { label: "Más de 90", value: t.d90, bad: t.d90 > 0 },
  ];

  const download = () => {
    const csv = receivablesCsv(
      data.rows.map((r) => {
        const c = data.names.get(r.customer_id);
        return { ...r, name: c?.business_name || c?.full_name || "", phone: c?.phone ?? "" };
      }),
    );
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `cuentas-por-cobrar-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" aria-label="Antigüedad de saldos">
        {tiles.map((x) => (
          <div key={x.label} className="rounded-xl border bg-card p-3">
            <p className="text-xs text-muted-foreground">{x.label}</p>
            <p
              className={`tabular-nums ${x.strong ? "text-lg font-semibold" : "font-medium"} ${x.bad ? "text-destructive" : ""}`}
            >
              {money(x.value)}
            </p>
          </div>
        ))}
      </section>

      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {data.rows.length} cliente(s) con saldo · vencido {money(t.overdue)}
        </p>
        <Button variant="outline" className="min-h-11 gap-2" onClick={download} disabled={!data.rows.length}>
          <Download className="size-4" /> Exportar CSV
        </Button>
      </div>

      {data.rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">Nadie debe nada. 🎉</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cliente</TableHead>
                <TableHead className="text-right">Saldo</TableHead>
                <TableHead className="text-right">Al día</TableHead>
                <TableHead className="text-right">1–30</TableHead>
                <TableHead className="text-right">31–60</TableHead>
                <TableHead className="text-right">61–90</TableHead>
                <TableHead className="text-right">+90</TableHead>
                <TableHead className="text-right">Facturas</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((r) => {
                const c = data.names.get(r.customer_id);
                const cell = (v: number) => (v > 0 ? money(v) : "—");
                return (
                  <TableRow key={r.customer_id}>
                    <TableCell>
                      <Link href={`/clientes/${r.customer_id}`} className="font-medium hover:underline">
                        {c?.business_name || c?.full_name || "Cliente"}
                      </Link>
                      {c?.phone && <span className="block text-xs text-muted-foreground">{formatPhone(c.phone)}</span>}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{money(r.balance)}</TableCell>
                    <TableCell className="text-right tabular-nums">{cell(r.bucket_current)}</TableCell>
                    <TableCell className="text-right tabular-nums">{cell(r.bucket_1_30)}</TableCell>
                    <TableCell className="text-right tabular-nums">{cell(r.bucket_31_60)}</TableCell>
                    <TableCell className="text-right tabular-nums">{cell(r.bucket_61_90)}</TableCell>
                    <TableCell className="text-right text-destructive tabular-nums">{cell(r.bucket_90_plus)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.open_invoices}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
