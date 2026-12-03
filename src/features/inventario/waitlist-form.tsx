"use client";

import { useState } from "react";
import { BellRing, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { waitlistRequestSchema } from "./schemas";

const ERRORS: Record<string, string> = {
  invalid_name: "Escribe tu nombre.",
  invalid_phone: "Revisa tu número de teléfono.",
  unavailable_items: "Este producto ya no está en el catálogo.",
  rate_limited: "Has enviado varias solicitudes. Inténtalo en unos minutos.",
};

/** "Avísame cuando llegue": nombre + teléfono, se avisa por WhatsApp. */
export function WaitlistForm({ variantId, label }: { variantId: string; label: string }) {
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  if (state === "done") {
    return (
      <p className="flex items-start gap-2 rounded-lg border border-success/40 bg-success/10 p-3 text-sm" role="status">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
        Listo. Te escribiremos por WhatsApp cuando llegue {label}.
      </p>
    );
  }

  return (
    <form
      className="grid gap-3 rounded-lg border p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const parsed = waitlistRequestSchema.safeParse({
          variant_id: variantId,
          name: f.get("name"),
          phone: f.get("phone"),
          website: f.get("website") ?? "",
        });
        if (!parsed.success) {
          setError(parsed.error.issues[0]?.message ?? "Revisa los datos");
          return;
        }
        setError(null);
        setState("sending");
        const res = await fetch("/api/lista-espera", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed.data),
        }).catch(() => null);
        if (res?.ok) {
          setState("done");
          return;
        }
        const json = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
        setError(ERRORS[json?.error ?? ""] ?? "No pudimos guardar tu solicitud. Inténtalo de nuevo.");
        setState("idle");
      }}
    >
      <p className="flex items-center gap-2 font-medium">
        <BellRing className="size-4" /> Avísame cuando llegue
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`wl-name-${variantId}`}>Nombre</Label>
          <Input id={`wl-name-${variantId}`} name="name" autoComplete="name" required className="h-11" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`wl-phone-${variantId}`}>WhatsApp</Label>
          <Input
            id={`wl-phone-${variantId}`}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            placeholder="809-000-0000"
            className="h-11"
          />
        </div>
      </div>
      {/* Trampa para bots */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="secondary" className="min-h-11" disabled={state === "sending"}>
        {state === "sending" && <Loader2 className="size-4 animate-spin" />} Avisarme
      </Button>
    </form>
  );
}
