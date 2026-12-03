"use client";

import { useState, useTransition } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getStoreStatus } from "@/features/horario/store-status";
import { statusText } from "@/features/horario/status-banner";
import { normalizeSpecialDays } from "@/features/tienda/normalize";
import { WEEKDAY_NAMES } from "@/lib/format/datetime";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { saveHours, setManualOverride } from "./actions";
import { hoursSchema, type HoursInput } from "./schemas";

type Shift = { opens: string; closes: string };
type Week = Shift[][]; // índice = día (0 = domingo)
type Special = { date: string; label: string; closed: boolean; shifts: Shift[] };
type Override = "auto" | "open" | "closed";

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const hhmm = (t: string) => t.slice(0, 5);

async function load() {
  const supabase = getBrowserSupabase();
  const [hours, special, settings] = await Promise.all([
    supabase.from("business_hours").select("weekday, opens_at, closes_at").order("opens_at"),
    supabase.from("special_days").select("*").order("date"),
    supabase.from("store_settings").select("manual_override, allow_scheduled_orders, timezone").eq("id", 1).single(),
  ]);
  if (hours.error) throw hours.error;
  if (special.error) throw special.error;
  if (settings.error) throw settings.error;
  const week: Week = Array.from({ length: 7 }, () => []);
  for (const h of hours.data) week[h.weekday].push({ opens: hhmm(h.opens_at), closes: hhmm(h.closes_at) });
  return {
    week,
    special: normalizeSpecialDays(special.data).map((s) => ({
      ...s,
      shifts: s.shifts.map((x) => ({ opens: hhmm(x.opens), closes: hhmm(x.closes) })),
    })),
    override: settings.data.manual_override as Override,
    scheduled: settings.data.allow_scheduled_orders,
    timeZone: settings.data.timezone,
  };
}

export function HoursEditor() {
  const { data, isLoading, error } = useQuery({ queryKey: ["hours-admin"], queryFn: load });
  if (isLoading) return <Skeleton className="h-[500px] rounded-xl" />;
  if (error || !data) return <p className="text-destructive">No se pudo cargar el horario.</p>;
  return <Inner initial={data} />;
}

function ShiftRow({ shift, onChange, onRemove }: { shift: Shift; onChange: (s: Shift) => void; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <Input
        type="time"
        className="h-11 w-32"
        value={shift.opens}
        onChange={(e) => onChange({ ...shift, opens: e.target.value })}
        aria-label="Abre"
      />
      <span className="text-muted-foreground">a</span>
      <Input
        type="time"
        className="h-11 w-32"
        value={shift.closes === "24:00" ? "23:59" : shift.closes}
        onChange={(e) => onChange({ ...shift, closes: e.target.value === "23:59" ? "24:00" : e.target.value })}
        aria-label="Cierra"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11"
        aria-label="Quitar turno"
        onClick={onRemove}
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}

function Inner({ initial }: { initial: Awaited<ReturnType<typeof load>> }) {
  const [week, setWeek] = useState<Week>(initial.week);
  const [special, setSpecial] = useState<Special[]>(initial.special);
  const [override, setOverride] = useState<Override>(initial.override);
  const [scheduled, setScheduled] = useState(initial.scheduled);
  const [pending, start] = useTransition();

  const payload: HoursInput = {
    weekly: week.flatMap((shifts, weekday) => shifts.map((s) => ({ weekday, opens_at: s.opens, closes_at: s.closes }))),
    special,
    manual_override: override,
    allow_scheduled_orders: scheduled,
  };

  const now = new Date();
  const preview = getStoreStatus({
    now,
    weekly: payload.weekly,
    specialDays: special,
    override,
    timeZone: initial.timeZone,
  });

  const setDay = (d: number, shifts: Shift[]) => setWeek((w) => w.map((x, i) => (i === d ? shifts : x)));

  function save() {
    const parsed = hoursSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Revisa el horario");
      return;
    }
    start(async () => {
      const r = await saveHours(payload);
      if (r.ok) toast.success("Horario guardado");
      else toast.error(r.error);
    });
  }

  function quickOverride(v: Override) {
    setOverride(v);
    start(async () => {
      const r = await setManualOverride(v);
      if (r.ok)
        toast.success(
          v === "auto"
            ? "La tienda sigue el horario"
            : v === "open"
              ? "Tienda forzada: ABIERTA"
              : "Tienda forzada: CERRADA",
        );
      else toast.error(r.error);
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <h2 className="font-heading text-lg">Interruptor manual</h2>
        <Tabs value={override} onValueChange={(v) => quickOverride(v as Override)}>
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="auto" className="min-h-10 flex-1">
              Automático
            </TabsTrigger>
            <TabsTrigger value="open" className="min-h-10 flex-1">
              Forzar abierto
            </TabsTrigger>
            <TabsTrigger value="closed" className="min-h-10 flex-1">
              Forzar cerrado
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <p
          className={cn(
            "rounded-lg px-3 py-2 text-sm",
            preview.abierto ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive",
          )}
          role="status"
        >
          Vista previa ahora: {statusText(preview, now, initial.timeZone)}
        </p>
        <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
          <span>
            Permitir pedidos programados cuando está cerrado
            <span className="block text-xs text-muted-foreground">
              Si está apagado, el botón de enviar pedido se bloquea.
            </span>
          </span>
          <Switch checked={scheduled} onCheckedChange={setScheduled} />
        </label>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <h2 className="font-heading text-lg">Horario semanal</h2>
        <p className="text-xs text-muted-foreground">
          Hora de República Dominicana. Puedes poner varios turnos por día (ej. 9:00–13:00 y 15:00–19:00).
        </p>
        <ul className="divide-y">
          {DAY_ORDER.map((d) => (
            <li key={d} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
              <span className="w-28 pt-2.5 text-sm font-medium capitalize">{WEEKDAY_NAMES[d]}</span>
              <div className="flex flex-1 flex-col gap-2">
                {week[d].length === 0 && <span className="pt-2.5 text-sm text-muted-foreground">Cerrado</span>}
                {week[d].map((s, i) => (
                  <ShiftRow
                    key={i}
                    shift={s}
                    onChange={(ns) =>
                      setDay(
                        d,
                        week[d].map((x, j) => (j === i ? ns : x)),
                      )
                    }
                    onRemove={() =>
                      setDay(
                        d,
                        week[d].filter((_, j) => j !== i),
                      )
                    }
                  />
                ))}
              </div>
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 gap-1"
                  onClick={() =>
                    setDay(d, [
                      ...week[d],
                      week[d].length ? { opens: "15:00", closes: "19:00" } : { opens: "09:00", closes: "13:00" },
                    ])
                  }
                >
                  <Plus className="size-4" /> Turno
                </Button>
                {d === 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11 gap-1"
                    title="Copiar el lunes a martes–sábado"
                    onClick={() =>
                      setWeek((w) => w.map((x, i) => (i >= 2 && i <= 6 ? w[1].map((s) => ({ ...s })) : x)))
                    }
                  >
                    <Copy className="size-4" /> Copiar a mar–sáb
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <h2 className="font-heading text-lg">Feriados y cierres especiales</h2>
        {special.length === 0 && <p className="text-sm text-muted-foreground">No hay días especiales.</p>}
        {special.map((sp, i) => {
          const update = (patch: Partial<Special>) =>
            setSpecial((list) => list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
          return (
            <div key={i} className="flex flex-col gap-3 rounded-lg border p-3">
              <div className="grid gap-2 sm:grid-cols-[160px_1fr_auto_auto] sm:items-end">
                <div className="grid gap-1">
                  <Label className="text-xs">Fecha</Label>
                  <Input
                    type="date"
                    className="h-11"
                    value={sp.date}
                    onChange={(e) => update({ date: e.target.value })}
                  />
                </div>
                <div className="grid gap-1">
                  <Label className="text-xs">Motivo</Label>
                  <Input
                    className="h-11"
                    value={sp.label}
                    onChange={(e) => update({ label: e.target.value })}
                    placeholder="Ej.: Navidad"
                  />
                </div>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <Switch
                    checked={sp.closed}
                    onCheckedChange={(v) =>
                      update({
                        closed: v,
                        shifts: v ? [] : sp.shifts.length ? sp.shifts : [{ opens: "09:00", closes: "13:00" }],
                      })
                    }
                  />
                  Cerrado todo el día
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label="Quitar día especial"
                  onClick={() => setSpecial((list) => list.filter((_, j) => j !== i))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
              {!sp.closed && (
                <div className="flex flex-col gap-2">
                  {sp.shifts.map((s, k) => (
                    <ShiftRow
                      key={k}
                      shift={s}
                      onChange={(ns) => update({ shifts: sp.shifts.map((x, j) => (j === k ? ns : x)) })}
                      onRemove={() => update({ shifts: sp.shifts.filter((_, j) => j !== k) })}
                    />
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-fit gap-1"
                    onClick={() => update({ shifts: [...sp.shifts, { opens: "09:00", closes: "13:00" }] })}
                  >
                    <Plus className="size-4" /> Turno
                  </Button>
                </div>
              )}
            </div>
          );
        })}
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-fit gap-2"
          onClick={() =>
            setSpecial((list) => [
              ...list,
              { date: new Date().toISOString().slice(0, 10), label: "", closed: true, shifts: [] },
            ])
          }
        >
          <Plus className="size-4" /> Día especial
        </Button>
      </section>

      <div className="sticky bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+0.5rem)] flex justify-end lg:bottom-4">
        <Button size="lg" className="min-h-12 shadow-lg" onClick={save} disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />} Guardar horario
        </Button>
      </div>
    </div>
  );
}
