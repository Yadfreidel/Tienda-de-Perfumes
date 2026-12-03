"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { applyWholesale } from "./actions";
import { BUSINESS_TYPES } from "./schemas";

export function ApplicationForm({ defaultName, defaultPhone }: { defaultName: string; defaultPhone: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <p role="status" className="rounded-xl border bg-card p-5">
        Recibimos tu solicitud. Te avisaremos por WhatsApp cuando la revisemos.
      </p>
    );
  }

  return (
    <form
      className="grid gap-4 rounded-xl border bg-card p-5"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const get = (k: string) => String(f.get(k) ?? "");
        setError(null);
        start(async () => {
          const res = await applyWholesale({
            business_name: get("business_name"),
            contact_name: get("contact_name"),
            phone: get("phone"),
            rnc: get("rnc"),
            city: get("city"),
            business_type: get("business_type"),
            monthly_volume: get("monthly_volume"),
            message: get("message"),
            website: get("website"),
          });
          if (!res.ok) return setError(res.error);
          setSent(true);
          router.refresh();
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="business_name" label="Nombre del negocio" required autoComplete="organization" />
        <Field
          name="contact_name"
          label="Persona de contacto"
          required
          defaultValue={defaultName}
          autoComplete="name"
        />
        <Field
          name="phone"
          label="WhatsApp"
          required
          type="tel"
          inputMode="tel"
          defaultValue={defaultPhone}
          autoComplete="tel"
          placeholder="809 000 0000"
        />
        <Field name="rnc" label="RNC o cédula (opcional)" inputMode="numeric" />
        <Field name="city" label="Ciudad" autoComplete="address-level2" />
        <div className="grid gap-1.5">
          <Label htmlFor="business_type">Tipo de negocio</Label>
          <select
            id="business_type"
            name="business_type"
            defaultValue="revendedor"
            className="h-11 rounded-md border bg-background px-3 text-sm"
          >
            {Object.entries(BUSINESS_TYPES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <Field name="monthly_volume" label="Unidades aproximadas al mes" placeholder="Ej.: 20 a 50" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="message">Comentario (opcional)</Label>
        <Textarea id="message" name="message" maxLength={600} rows={3} />
      </div>
      <div className="sr-only" aria-hidden="true">
        <label htmlFor="website">No llenar</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="min-h-11">
        {pending ? "Enviando…" : "Enviar solicitud"}
      </Button>
    </form>
  );
}

function Field({ name, label, ...rest }: { name: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} className="h-11" {...rest} />
    </div>
  );
}
