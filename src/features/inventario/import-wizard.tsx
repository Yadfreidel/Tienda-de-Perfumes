"use client";

import { useMemo, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Undo2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format/datetime";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { importInventory, revertImport, type ImportResult } from "./actions";
import {
  IMPORT_COLUMNS,
  parseCsv,
  rowsFromTable,
  templateCsv,
  validateRows,
  type ImportField,
  type ImportRow,
  type ValidationContext,
} from "./import-parse";

const PAGE = 50;

async function fetchContext(): Promise<ValidationContext> {
  const supabase = getBrowserSupabase();
  const [variants, brands] = await Promise.all([
    supabase.from("product_variants").select("sku, kind").limit(20000),
    supabase.from("brands").select("name").limit(5000),
  ]);
  if (variants.error) throw variants.error;
  if (brands.error) throw brands.error;
  return {
    existingSkus: new Set(variants.data.filter((v) => v.kind === "bottle").map((v) => v.sku.toUpperCase())),
    decantSkus: new Set(variants.data.filter((v) => v.kind === "decant").map((v) => v.sku.toUpperCase())),
    brands: new Set(brands.data.map((b) => b.name.toLowerCase())),
  };
}

async function fetchJobs() {
  const { data, error } = await getBrowserSupabase()
    .from("import_jobs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw error;
  return data;
}

function downloadTemplate() {
  const blob = new Blob([templateCsv()], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "plantilla-inventario-limen7.csv";
  a.click();
  URL.revokeObjectURL(url);
}

async function readTable(file: File): Promise<unknown[][]> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    return (await readSheet(file)) as unknown[][];
  }
  if (/\.(csv|txt)$/i.test(file.name)) return parseCsv(await file.text());
  throw new Error("Use un archivo .csv o .xlsx");
}

export function ImportWizard() {
  const queryClient = useQueryClient();
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [headerProblems, setHeaderProblems] = useState<{ unknown: string[]; missing: string[] } | null>(null);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();
  const { data: ctx, error: ctxError } = useQuery({ queryKey: ["import-context"], queryFn: fetchContext });
  const { data: jobs } = useQuery({ queryKey: ["import-jobs"], queryFn: fetchJobs });

  const validated = useMemo(() => (ctx ? validateRows(rows, ctx) : []), [rows, ctx]);
  const errorCount = validated.filter((v) => v.issues.some((i) => i.level === "error")).length;
  const warningCount = validated.filter((v) => v.issues.some((i) => i.level === "warning")).length;
  const shown = onlyIssues ? validated.filter((v) => v.issues.length > 0) : validated;
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const pageRows = shown.slice((page - 1) * PAGE, page * PAGE);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setResult(null);
    try {
      const table = await readTable(file);
      const r = rowsFromTable(table);
      if (r.rows.length > 5000) throw new Error("Máximo 5,000 filas por archivo");
      setFileName(file.name);
      setRows(r.rows);
      setHeaderProblems({ unknown: r.unknownHeaders, missing: r.missingRequired });
      setPage(1);
      if (r.rows.length === 0) toast.error("El archivo no tiene filas con datos");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  function edit(rowNumber: number, field: ImportField, value: string) {
    setRows((rs) => rs.map((r) => (r.row === rowNumber ? { ...r, [field]: value } : r)));
  }

  function runImport() {
    start(async () => {
      const r = await importInventory(fileName, rows);
      if (!r.ok || !r.data) {
        toast.error(r.ok ? "No se pudo importar" : r.error);
        return;
      }
      setResult(r.data);
      setRows([]);
      setHeaderProblems(null);
      toast.success("Inventario importado");
      queryClient.invalidateQueries({ queryKey: ["import-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["import-context"] });
      queryClient.invalidateQueries({ queryKey: ["stock"] });
    });
  }

  function undo(jobId: string) {
    if (!window.confirm("¿Deshacer esta importación? Se retira su stock y se desactivan los productos que creó.")) {
      return;
    }
    start(async () => {
      const r = await revertImport(jobId);
      if (!r.ok) toast.error(r.error);
      else {
        toast.success("Importación deshecha");
        if (result?.job_id === jobId) setResult(null);
        queryClient.invalidateQueries({ queryKey: ["import-jobs"] });
        queryClient.invalidateQueries({ queryKey: ["stock"] });
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <ol className="grid gap-3 md:grid-cols-3">
        <li className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Paso 1</p>
          <p className="font-medium">Descargue la plantilla</p>
          <p className="mt-1 text-sm text-muted-foreground">Ábrala en Excel, llénela y guárdela como .xlsx o .csv.</p>
          <Button variant="outline" className="mt-3 min-h-11 gap-2" onClick={downloadTemplate}>
            <Download className="size-4" /> Plantilla
          </Button>
        </li>
        <li className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Paso 2</p>
          <p className="font-medium">Suba el archivo</p>
          <p className="mt-1 text-sm text-muted-foreground">Revise y corrija las filas marcadas antes de importar.</p>
          <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm focus-within:ring-2 focus-within:ring-ring hover:bg-accent">
            <Upload className="size-4" /> Elegir archivo
            <input
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </li>
        <li className="rounded-xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Paso 3</p>
          <p className="font-medium">Importe como lotes de apertura</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Cada fila es un lote con su costo. Puede deshacerlo mientras no se haya vendido nada.
          </p>
        </li>
      </ol>

      <details className="rounded-xl border bg-card p-4 text-sm">
        <summary className="cursor-pointer font-medium">Columnas de la plantilla</summary>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {IMPORT_COLUMNS.map((c) => (
            <li key={c.key}>
              <code className="font-mono">{c.header}</code>
              {c.required && " *"} — <span className="text-muted-foreground">{c.hint}</span>
            </li>
          ))}
        </ul>
      </details>

      {ctxError && <p className="text-destructive">{(ctxError as Error).message}</p>}

      {result && (
        <Alert>
          <CheckCircle2 className="size-4" />
          <AlertTitle>Importación completa</AlertTitle>
          <AlertDescription>
            {result.lots} lotes con {result.units} unidades. {result.products_created} productos y{" "}
            {result.variants_created} presentaciones nuevas.
            {result.existing_skus.length > 0 &&
              ` A ${result.existing_skus.length} códigos que ya existían solo se les agregó stock (precio sin cambios).`}
          </AlertDescription>
        </Alert>
      )}

      {headerProblems && (headerProblems.missing.length > 0 || headerProblems.unknown.length > 0) && (
        <Alert variant={headerProblems.missing.length > 0 ? "destructive" : "default"}>
          <AlertTriangle className="size-4" />
          <AlertTitle>Revise los encabezados</AlertTitle>
          <AlertDescription>
            {headerProblems.missing.length > 0 && <p>Faltan columnas: {headerProblems.missing.join(", ")}.</p>}
            {headerProblems.unknown.length > 0 && <p>Se ignoran: {headerProblems.unknown.join(", ")}.</p>}
          </AlertDescription>
        </Alert>
      )}

      {rows.length > 0 && (
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center gap-3">
            <FileSpreadsheet className="size-5 text-muted-foreground" />
            <span className="font-medium">{fileName}</span>
            <Badge variant="secondary">{rows.length} filas</Badge>
            {errorCount > 0 && <Badge variant="destructive">{errorCount} con errores</Badge>}
            {warningCount > 0 && <Badge variant="outline">{warningCount} con avisos</Badge>}
            <label className="ml-auto flex min-h-11 items-center gap-2 text-sm">
              <Checkbox
                checked={onlyIssues}
                onCheckedChange={(v) => {
                  setOnlyIssues(v === true);
                  setPage(1);
                }}
              />
              Solo filas con errores o avisos
            </label>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[1100px] text-xs">
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th className="p-2 font-medium">Fila</th>
                  {IMPORT_COLUMNS.map((c) => (
                    <th key={c.key} className="p-2 font-medium">
                      {c.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageRows.map(({ row, issues, isNew }) => {
                  const byField = new Map(issues.map((i) => [i.field, i]));
                  return (
                    <tr key={row.row} className="border-t align-top">
                      <td className="p-2">
                        <span className="font-mono">{row.row}</span>
                        {isNew && (
                          <Badge variant="secondary" className="mt-1 block w-fit">
                            Nuevo
                          </Badge>
                        )}
                        {issues
                          .filter((i) => i.field === "row")
                          .map((i) => (
                            <p key={i.message} className="mt-1 w-32 text-warning">
                              {i.message}
                            </p>
                          ))}
                      </td>
                      {IMPORT_COLUMNS.map((c) => {
                        const issue = byField.get(c.key);
                        return (
                          <td key={c.key} className="p-1">
                            <Input
                              value={row[c.key]}
                              aria-label={`Fila ${row.row}, ${c.header}`}
                              aria-invalid={issue?.level === "error"}
                              onChange={(e) => edit(row.row, c.key, e.target.value)}
                              className={cn(
                                "h-9 min-w-24 text-xs",
                                issue?.level === "error" && "border-destructive",
                                issue?.level === "warning" && "border-warning",
                              )}
                            />
                            {issue && (
                              <p
                                className={issue.level === "error" ? "mt-0.5 text-destructive" : "mt-0.5 text-warning"}
                              >
                                {issue.message}
                              </p>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <div className="flex items-center justify-center gap-2">
              <Button variant="outline" className="min-h-11" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </Button>
              <span className="text-sm text-muted-foreground">
                Página {page} de {pages}
              </span>
              <Button
                variant="outline"
                className="min-h-11"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Siguiente
              </Button>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              className="min-h-11 gap-2"
              disabled={pending || errorCount > 0 || (headerProblems?.missing.length ?? 0) > 0 || !ctx}
              onClick={runImport}
            >
              {pending && <Loader2 className="size-4 animate-spin" />} Importar {rows.length} filas
            </Button>
            <Button
              variant="ghost"
              className="min-h-11"
              onClick={() => {
                setRows([]);
                setHeaderProblems(null);
              }}
            >
              Descartar
            </Button>
            {errorCount > 0 && (
              <p className="self-center text-sm text-destructive">Corrija las filas con error para poder importar.</p>
            )}
          </div>
        </section>
      )}

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 font-heading text-lg">Importaciones anteriores</h2>
        {!jobs && <Skeleton className="h-20" />}
        {jobs?.length === 0 && <p className="text-sm text-muted-foreground">Ninguna todavía.</p>}
        <ul className="divide-y">
          {jobs?.map((j) => {
            const s = j.summary as { lots?: number; units?: number; products_created?: number } | null;
            return (
              <li key={j.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                <span className="font-medium">{j.file_name}</span>
                <span className="text-muted-foreground">{formatDateTime(j.created_at)}</span>
                <span className="text-muted-foreground">
                  {s?.lots ?? 0} lotes · {s?.units ?? 0} unidades · {s?.products_created ?? 0} productos nuevos
                </span>
                {j.status === "reverted" ? (
                  <Badge variant="secondary" className="sm:ml-auto">
                    Deshecha
                  </Badge>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-10 gap-1 sm:ml-auto"
                    disabled={pending}
                    onClick={() => undo(j.id)}
                  >
                    <Undo2 className="size-4" /> Deshacer
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
