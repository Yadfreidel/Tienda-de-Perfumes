"use client";

import { useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format/datetime";
import { formatPhone, toWhatsAppNumber } from "@/lib/format/phone";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { markWaitlistNotified } from "./actions";

async function fetchWaitlist(showNotified: boolean) {
  const supabase = getBrowserSupabase();
  let q = supabase
    .from("waitlist")
    .select(
      "id, name, phone, created_at, notified_at, variant_id, product_variants(sku, kind, size_ml, products(name, slug))",
    )
    .order("created_at", { ascending: false })
    .limit(300);
  if (!showNotified) q = q.is("notified_at", null);
  const { data, error } = await q;
  if (error) throw error;
  const variantIds = [...new Set(data.map((d) => d.variant_id))];
  const avail = await Promise.all(
    variantIds.map(async (id) => {
      const { data: n } = await supabase.rpc("variant_available", { p_variant: id });
      return [id, Number(n ?? 0) >= 1] as const;
    }),
  );
  return { rows: data, inStock: new Map(avail) };
}

function variantName(v: { kind: string; size_ml: number } | null) {
  if (!v) return "";
  return `${v.kind === "decant" ? "Decant " : ""}${Number(v.size_ml)} ml`;
}

export function WaitlistAdmin({ businessName, siteUrl }: { businessName: string; siteUrl: string }) {
  const queryClient = useQueryClient();
  const [showNotified, setShowNotified] = useState(false);
  const [pending, start] = useTransition();
  const { data, isLoading, error } = useQuery({
    queryKey: ["waitlist", showNotified],
    queryFn: () => fetchWaitlist(showNotified),
  });

  const mark = (ids: string[], notified: boolean) =>
    start(async () => {
      const r = await markWaitlistNotified(ids, notified);
      if (!r.ok) toast.error(r.error);
      queryClient.invalidateQueries({ queryKey: ["waitlist"] });
    });

  return (
    <div className="flex flex-col gap-4">
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Checkbox checked={showNotified} onCheckedChange={(v) => setShowNotified(v === true)} />
        Mostrar también los ya avisados
      </label>
      {error && <p className="text-destructive">{(error as Error).message}</p>}
      {isLoading && <Skeleton className="h-40 rounded-xl" />}
      {data?.rows.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
          Nadie está esperando un producto.
        </p>
      )}
      <ul className="grid gap-2">
        {data?.rows.map((w) => {
          const v = w.product_variants;
          const product = v?.products?.name ?? "Producto";
          const available = data.inStock.get(w.variant_id) ?? false;
          const link = v?.products?.slug ? `${siteUrl}/producto/${v.products.slug}` : siteUrl;
          const text = `Hola ${w.name}, te escribimos de ${businessName}: ya tenemos disponible ${product} ${variantName(v)}. ${link}`;
          const wa = `https://wa.me/${toWhatsAppNumber(w.phone)}?text=${encodeURIComponent(text)}`;
          return (
            <li
              key={w.id}
              className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:gap-4"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {product} · {variantName(v)}{" "}
                  {available ? (
                    <Badge className="ml-1">Disponible</Badge>
                  ) : (
                    <Badge variant="outline" className="ml-1">
                      Agotado
                    </Badge>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">
                  {w.name} · {formatPhone(w.phone)} · {formatDateTime(w.created_at)}
                </p>
                {w.notified_at && (
                  <p className="text-xs text-muted-foreground">Avisado {formatDateTime(w.notified_at)}</p>
                )}
              </div>
              {w.notified_at ? (
                <Button
                  variant="ghost"
                  className="min-h-11 gap-2"
                  disabled={pending}
                  onClick={() => mark([w.id], false)}
                >
                  <Undo2 className="size-4" /> Marcar pendiente
                </Button>
              ) : (
                <Button
                  asChild
                  variant={available ? "default" : "outline"}
                  className="min-h-11 gap-2"
                  onClick={() => mark([w.id], true)}
                >
                  <a href={wa} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="size-4" /> Avisar por WhatsApp
                  </a>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
