import { z } from "zod";

export const paymentInput = z
  .object({
    orderId: z.uuid(),
    method: z.enum(["transfer", "card", "cash"]),
    amount: z.number().positive().max(9_999_999_999.99),
    reference: z.string().trim().max(80),
  })
  .refine(
    (input) => input.method !== "transfer" || input.reference.length > 0,
    "Indica la referencia de la transferencia.",
  );

export const noticeKind = z.enum(["received", "paid"]);

export type OrderPayment = {
  status: "pending" | "paid" | "reversed" | "cancelled";
  confirmable: boolean;
  amount: number;
  invoice_id: string | null;
  receipt: boolean;
  prepaid: boolean;
  verified_at: string | null;
  verified_by: string | null;
  method: "transfer" | "card" | "cash" | null;
  reference: string | null;
  confirmed_amount: number | null;
  consent: boolean;
  notices: Partial<Record<z.infer<typeof noticeKind>, { state: string; updated_at: string; error: string | null }>>;
};

export const ORDER_PAYMENT_LABELS = {
  pending: "Pendiente de verificación",
  paid: "Pagado",
  reversed: "Con devolución o anulado",
  cancelled: "Cancelado",
} as const;
