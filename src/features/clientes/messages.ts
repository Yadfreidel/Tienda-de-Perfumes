/** Textos de WhatsApp del módulo de clientes (sin enlaces ni datos internos). */

export function reminderMessage(p: {
  name: string;
  businessName: string;
  balance: string;
  overdue: string | null;
  invoices: { code: string; balance: string; due: string | null }[];
}): string {
  const lines = [
    `Hola, ${p.name}. Le saluda ${p.businessName}.`,
    `Le recordamos que su cuenta tiene un saldo pendiente de ${p.balance}${p.overdue ? `, de los cuales ${p.overdue} ya vencieron` : ""}.`,
    "",
    ...p.invoices.slice(0, 10).map((i) => `• ${i.code}: ${i.balance}${i.due ? ` (vence ${i.due})` : ""}`),
    ...(p.invoices.length > 10 ? [`• y ${p.invoices.length - 10} factura(s) más`] : []),
    "",
    "Si ya realizó el pago, por favor envíenos el comprobante. ¡Gracias!",
  ];
  return lines.join("\n");
}

export function applicationMessage(p: {
  name: string;
  businessName: string;
  approved: boolean;
  note?: string | null;
  storeUrl: string;
}): string {
  if (p.approved) {
    return [
      `Hola, ${p.name}. ¡Buenas noticias de ${p.businessName}!`,
      "Su cuenta mayorista fue aprobada. Ya puede ver los precios por volumen y hacer su pedido aquí:",
      `${p.storeUrl}/mayoreo`,
      p.note ? `\nNota: ${p.note}` : "",
    ]
      .join("\n")
      .trim();
  }
  return [
    `Hola, ${p.name}. Le saluda ${p.businessName}.`,
    "Por ahora no pudimos aprobar su solicitud de cuenta mayorista.",
    p.note ? `Motivo: ${p.note}` : "",
    "Puede escribirnos por aquí si tiene preguntas.",
  ]
    .filter(Boolean)
    .join("\n");
}
