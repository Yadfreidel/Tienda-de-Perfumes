"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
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
import { Textarea } from "@/components/ui/textarea";
import { adjustStock, setStockCount } from "./actions";
import { describeStock } from "./math";
import type { StockRow } from "./queries";
import { ADJUST_REASONS, type AdjustReason } from "./schemas";

type Props = { row: StockRow | null; onClose: () => void; onDone: () => void };

const OUT_REASONS: AdjustReason[] = ["merma", "rotura", "regalo", "muestra", "otro"];
const IN_REASONS: AdjustReason[] = ["hallazgo", "otro"];

/** Ajuste con motivo obligatorio: salida (merma, rotura…) o entrada (encontrado). */
export function AdjustDialog({
  row,
  onClose,
  onDone,
  initialDirection = "out",
}: Omit<Props, "row"> & {
  row: Pick<StockRow, "variant_id" | "product_name" | "size_ml" | "remaining_ml"> | null;
  initialDirection?: "out" | "in";
}) {
  const [direction, setDirection] = useState(initialDirection);
  const [units, setUnits] = useState("1");
  const [unit, setUnit] = useState<"frascos" | "ml">("frascos");
  const [reason, setReason] = useState<AdjustReason | "">("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  if (!row) return null;
  const reasons = direction === "out" ? OUT_REASONS : IN_REASONS;
  const amount = Number(units.replace(",", "."));
  const asUnits = unit === "ml" ? amount / row.size_ml : amount;

  function submit() {
    if (!row || !reason) {
      toast.error("Elige el motivo");
      return;
    }
    if (!(asUnits > 0)) {
      toast.error("Escribe una cantidad mayor que cero");
      return;
    }
    start(async () => {
      const r = await adjustStock({
        variant_id: row.variant_id,
        units: direction === "out" ? -asUnits : asUnits,
        reason,
        note,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Ajuste guardado");
      onDone();
      onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ajustar existencia</DialogTitle>
          <DialogDescription>
            {row.product_name} · {row.size_ml} ml — hay {describeStock(row.remaining_ml, row.size_ml)}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo de ajuste">
            {(["out", "in"] as const).map((d) => (
              <Button
                key={d}
                type="button"
                role="radio"
                aria-checked={direction === d}
                variant={direction === d ? "default" : "outline"}
                className="min-h-11"
                onClick={() => {
                  setDirection(d);
                  setReason("");
                }}
              >
                {d === "out" ? "Salida" : "Entrada"}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="adj-units">Cantidad</Label>
              <Input
                id="adj-units"
                inputMode="decimal"
                value={units}
                onChange={(e) => setUnits(e.target.value)}
                className="h-11"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Unidad</Label>
              <Select value={unit} onValueChange={(v) => setUnit(v as "frascos" | "ml")}>
                <SelectTrigger className="h-11 w-32" aria-label="Unidad">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="frascos">Frascos</SelectItem>
                  <SelectItem value="ml">ml</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Motivo</Label>
            <Select value={reason} onValueChange={(v) => setReason(v as AdjustReason)}>
              <SelectTrigger className="h-11" aria-label="Motivo">
                <SelectValue placeholder="Elige el motivo" />
              </SelectTrigger>
              <SelectContent>
                {reasons.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ADJUST_REASONS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="adj-note">Nota {reason === "otro" ? "(obligatoria)" : "(opcional)"}</Label>
            <Textarea id="adj-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" className="min-h-11" onClick={onClose}>
            Cancelar
          </Button>
          <Button className="min-h-11" onClick={submit} disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" />} Guardar ajuste
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Conteo físico: se escribe lo que hay y el sistema registra la diferencia. */
export function CountDialog({ row, onClose, onDone }: Props) {
  const [full, setFull] = useState(row ? String(row.full_units) : "0");
  const [open, setOpen] = useState(row ? String(row.open_ml) : "0");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  if (!row) return null;

  const counted = Number(full) * row.size_ml + Number(open.replace(",", "."));
  const delta = Math.round((counted - row.remaining_ml) * 100) / 100;

  function submit() {
    if (!row) return;
    start(async () => {
      const r = await setStockCount(
        { variant_id: row.variant_id, full_units: full, open_ml: open.replace(",", "."), note },
        row.size_ml,
      );
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(r.data?.deltaMl ? "Conteo guardado; diferencia registrada" : "Conteo guardado; sin diferencias");
      onDone();
      onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Conteo físico</DialogTitle>
          <DialogDescription>
            {row.product_name} · {row.size_ml} ml — el sistema tiene {describeStock(row.remaining_ml, row.size_ml)}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="count-full">Frascos cerrados</Label>
            <Input
              id="count-full"
              inputMode="numeric"
              value={full}
              onChange={(e) => setFull(e.target.value.replace(/\D/g, ""))}
              className="h-11"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="count-open">ml en frasco abierto</Label>
            <Input
              id="count-open"
              inputMode="decimal"
              value={open}
              onChange={(e) => setOpen(e.target.value)}
              className="h-11"
            />
          </div>
          <div className="col-span-2 grid gap-1.5">
            <Label htmlFor="count-note">Nota (opcional)</Label>
            <Textarea id="count-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
          </div>
        </div>
        <p className="text-sm" aria-live="polite">
          {Number.isFinite(delta) && delta !== 0 ? (
            <>
              Diferencia:{" "}
              <strong className={delta < 0 ? "text-destructive" : "text-success"}>
                {delta > 0 ? "+" : ""}
                {delta} ml
              </strong>{" "}
              ({delta > 0 ? "entrada" : "salida"} por conteo)
            </>
          ) : (
            "Sin diferencias con el sistema."
          )}
        </p>
        <DialogFooter>
          <Button variant="ghost" className="min-h-11" onClick={onClose}>
            Cancelar
          </Button>
          <Button className="min-h-11" onClick={submit} disabled={pending || !Number.isFinite(delta)}>
            {pending && <Loader2 className="size-4 animate-spin" />} Guardar conteo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
