import "server-only";

import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { azulHash } from "./azul-signature";

const TEST_URL = "https://pruebas.azul.com.do/PaymentPage/";

export function azulConfig() {
  const {
    AZUL_MERCHANT_ID: merchantId,
    AZUL_AUTH_KEY: key,
    AZUL_DOP_CODE: currencyCode,
    AZUL_RETURN_ORIGIN: returnOrigin,
  } = process.env;
  if (
    !isSupabaseConfigured ||
    !(process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    !merchantId ||
    !key ||
    !currencyCode ||
    !returnOrigin
  )
    return null;
  const origin = URL.parse(returnOrigin);
  if (!origin || origin.protocol !== "https:" || origin.origin !== returnOrigin) return null;
  return { merchantId, key, currencyCode, origin: origin.origin };
}

export function azulEnabled() {
  return process.env.AZUL_ENABLE_TEST_PAYMENTS === "true" && Boolean(azulConfig());
}

export function azulForm(
  config: NonNullable<ReturnType<typeof azulConfig>>,
  id: string,
  reference: string,
  amount: number,
  tax: number,
) {
  const callback = new URL(`/api/azul/retorno/${id}`, config.origin).href;
  const fields = {
    MerchantId: config.merchantId,
    MerchantName: "Limen 7 Fragrances",
    MerchantType: "ECommerce",
    CurrencyCode: config.currencyCode,
    OrderNumber: reference,
    Amount: String(amount),
    ITBIS: String(tax).padStart(3, "0"),
    ApprovedUrl: callback,
    DeclinedUrl: callback,
    CancelUrl: callback,
    UseCustomField1: "0",
    CustomField1Label: "",
    CustomField1Value: "",
    UseCustomField2: "0",
    CustomField2Label: "",
    CustomField2Value: "",
  };
  return {
    action: TEST_URL,
    fields: { ...fields, AuthHash: azulHash(Object.values(fields), config.key), ShowTransactionResult: "0" },
  };
}

const statusSchema = z.object({
  status: z.enum(["pending", "paid", "declined", "cancelled"]),
  number: z.string(),
  reference: z.string(),
  amount: z.number().int().positive(),
  merchantId: z.string(),
  currencyCode: z.string(),
  currency: z.literal("DOP"),
});

export async function azulStatus(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const { data, error } = await getAdminSupabase().rpc("azul_payment_status", { p_id: id });
  if (error) throw new Error("No se pudo consultar el pago AZUL");
  const parsed = statusSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}
