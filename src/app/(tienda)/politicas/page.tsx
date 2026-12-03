import type { Metadata } from "next";
import { getStoreSettings } from "@/features/tienda/data";

export const metadata: Metadata = { title: "Políticas" };

export default async function PoliciesPage() {
  const s = await getStoreSettings();
  const sections = [
    { id: "cambios", title: "Cambios y devoluciones", body: s.policy_returns },
    { id: "garantia", title: "Garantía", body: s.policy_warranty },
    { id: "privacidad", title: "Privacidad", body: s.policy_privacy },
    { id: "terminos", title: "Términos y condiciones", body: s.policy_terms },
  ];
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-8 font-heading text-3xl tracking-wider">Políticas</h1>
      <div className="flex flex-col gap-8">
        {sections.map((sec) => (
          <section key={sec.id} id={sec.id} className="scroll-mt-24">
            <h2 className="mb-2 font-heading text-xl tracking-wide">{sec.title}</h2>
            <p className="leading-relaxed whitespace-pre-line text-muted-foreground">
              {sec.body ?? "Pendiente de publicar."}
            </p>
          </section>
        ))}
      </div>
    </div>
  );
}
