import { WhatsAppIcon } from "@/components/icons/social";
import { toWhatsAppNumber } from "@/lib/format/phone";

/** Botón flotante de WhatsApp (encima del menú inferior en celular). */
export function WhatsAppFab({ number, businessName }: { number: string; businessName: string }) {
  const text = encodeURIComponent(`Hola ${businessName}, tengo una consulta.`);
  return (
    <a
      href={`https://wa.me/${toWhatsAppNumber(number)}?text=${text}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Escríbenos por WhatsApp"
      className="fixed right-4 bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+1rem)] z-30 grid size-14 place-items-center rounded-full bg-[#25d366] text-white shadow-lg shadow-black/40 transition-transform hover:scale-105 lg:bottom-6"
    >
      <WhatsAppIcon className="size-7" />
    </a>
  );
}
