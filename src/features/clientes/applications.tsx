"use client";

import { useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, MessageCircle, X } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { reviewApplication, type ReviewResult } from "@/features/mayoreo/actions";
import { BUSINESS_TYPES } from "@/features/mayoreo/schemas";
import { buildWhatsAppUrl } from "@/features/whatsapp/order-message";
import { formatDateTime } from "@/lib/format/datetime";
import { formatPhone } from "@/lib/format/phone";
import { applicationMessage } from "./messages";
import { fetchApplications, type Application } from "./queries";

const STATUS: Record<string, string> = { pending: "En revisión", approved: "Aprobada", rejected: "Rechazada" };

export function Applications({ businessName, storeUrl }: { businessName: string; storeUrl: string }) {
  const [tab, setTab] = useState<"pending" | "reviewed">("pending");
  const [reviewing, setReviewing] = useState<{ app: Application; approve: boolean } | null>(null);
  const [notify, setNotify] = useState<{ result: ReviewResult; note: string | null } | null>(null);
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["wholesale-applications", tab],
    queryFn: () => fetchApplications(tab),
  });

  return (
    <div className="flex flex-col gap-4">
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="pending">Pendientes</TabsTrigger>
          <TabsTrigger value="reviewed">Revisadas</TabsTrigger>
        </TabsList>
      </Tabs>

      {notify && (
        <div role="status" className="flex flex-col gap-2 rounded-xl border bg-card p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm">
            {notify.result.status === "approved" ? "Solicitud aprobada" : "Solicitud rechazada"}:{" "}
            {notify.result.business_name}. Avísale por WhatsApp.
          </p>
          <Button asChild className="min-h-11 gap-2">
            <a
              href={buildWhatsAppUrl(
                notify.result.phone,
                applicationMessage({
                  name: notify.result.contact_name,
                  businessName,
                  approved: notify.result.status === "approved",
                  note: notify.note,
                  storeUrl,
                }),
              )}
              target="_blank"
              rel="noreferrer"
              onClick={() => setNotify(null)}
            >
              <MessageCircle className="size-4" /> Avisar por WhatsApp
            </a>
          </Button>
        </div>
      )}

      {error && <p className="text-destructive">{(error as Error).message}</p>}
      {isLoading && <Skeleton className="h-60 rounded-xl" />}
      {data?.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
          {tab === "pending" ? "No hay solicitudes pendientes." : "Aún no se ha revisado ninguna."}
        </p>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {data?.map((a) => (
          <li key={a.id} className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium">{a.business_name}</p>
                <p className="text-muted-foreground">
                  {a.contact_name} · {formatPhone(a.phone)}
                </p>
              </div>
              <Badge
                variant={a.status === "approved" ? "default" : a.status === "rejected" ? "destructive" : "secondary"}
              >
                {STATUS[a.status] ?? a.status}
              </Badge>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Tipo</dt>
              <dd>{BUSINESS_TYPES[a.business_type as keyof typeof BUSINESS_TYPES] ?? a.business_type}</dd>
              {a.city && (
                <>
                  <dt className="text-muted-foreground">Ciudad</dt>
                  <dd>{a.city}</dd>
                </>
              )}
              {a.rnc && (
                <>
                  <dt className="text-muted-foreground">RNC</dt>
                  <dd>{a.rnc}</dd>
                </>
              )}
              {a.monthly_volume && (
                <>
                  <dt className="text-muted-foreground">Volumen</dt>
                  <dd>{a.monthly_volume}</dd>
                </>
              )}
              <dt className="text-muted-foreground">Enviada</dt>
              <dd>{formatDateTime(a.created_at)}</dd>
            </dl>
            {a.message && <p className="rounded-md bg-muted p-2 text-xs">{a.message}</p>}
            {a.review_note && <p className="text-xs text-muted-foreground">Nota: {a.review_note}</p>}
            {a.status === "pending" ? (
              <div className="mt-1 flex gap-2">
                <Button className="min-h-11 flex-1 gap-1" onClick={() => setReviewing({ app: a, approve: true })}>
                  <Check className="size-4" /> Aprobar
                </Button>
                <Button
                  variant="outline"
                  className="min-h-11 flex-1 gap-1"
                  onClick={() => setReviewing({ app: a, approve: false })}
                >
                  <X className="size-4" /> Rechazar
                </Button>
              </div>
            ) : (
              a.customer_id && (
                <Button asChild variant="outline" className="min-h-11">
                  <Link href={`/clientes/${a.customer_id}`}>Ver cliente</Link>
                </Button>
              )
            )}
          </li>
        ))}
      </ul>

      {reviewing && (
        <ReviewDialog
          app={reviewing.app}
          approve={reviewing.approve}
          onClose={() => setReviewing(null)}
          onDone={(result, note) => {
            setNotify({ result, note });
            void queryClient.invalidateQueries({ queryKey: ["wholesale-applications"] });
            void queryClient.invalidateQueries({ queryKey: ["customers"] });
          }}
        />
      )}
    </div>
  );
}

function ReviewDialog({
  app,
  approve,
  onClose,
  onDone,
}: {
  app: Application;
  approve: boolean;
  onClose: () => void;
  onDone: (r: ReviewResult, note: string | null) => void;
}) {
  const [note, setNote] = useState("");
  const [credit, setCredit] = useState(false);
  const [limit, setLimit] = useState("0");
  const [days, setDays] = useState("30");
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {approve ? "Aprobar" : "Rechazar"} {app.business_name}
          </DialogTitle>
          <DialogDescription>
            {approve
              ? "La cuenta pasa a mayorista y se crea o actualiza su ficha de cliente."
              : "La persona podrá enviar una nueva solicitud más adelante."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {approve && (
            <>
              <label className="flex items-center justify-between gap-2 text-sm">
                Dar crédito
                <Switch checked={credit} onCheckedChange={setCredit} />
              </label>
              {credit && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="rev-limit">Límite</Label>
                    <Input
                      id="rev-limit"
                      value={limit}
                      onChange={(e) => setLimit(e.target.value)}
                      inputMode="decimal"
                      className="h-11"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="rev-days">Días</Label>
                    <Input
                      id="rev-days"
                      value={days}
                      onChange={(e) => setDays(e.target.value)}
                      inputMode="numeric"
                      className="h-11"
                    />
                  </div>
                </div>
              )}
            </>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="rev-note">{approve ? "Nota (opcional)" : "Motivo"}</Label>
            <Textarea id="rev-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" className="min-h-11" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            className="min-h-11"
            variant={approve ? "default" : "destructive"}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await reviewApplication({
                  id: app.id,
                  approve,
                  note,
                  credit_limit: approve ? (credit ? Number(limit.replace(",", ".")) || 0 : 0) : null,
                  credit_days: Math.round(Number(days) || 30),
                });
                if (!r.ok) return void toast.error(r.error);
                toast.success(approve ? "Cuenta mayorista aprobada" : "Solicitud rechazada");
                onDone(r.data, note.trim() || null);
                onClose();
              })
            }
          >
            {pending && <Loader2 className="size-4 animate-spin" />} {approve ? "Aprobar" : "Rechazar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
