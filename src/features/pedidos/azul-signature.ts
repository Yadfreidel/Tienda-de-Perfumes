import { createHmac, timingSafeEqual } from "node:crypto";

export function azulHash(values: string[], key: string) {
  return createHmac("sha512", key)
    .update(values.join("") + key, "utf16le")
    .digest("hex");
}

const responseFields = [
  "OrderNumber",
  "Amount",
  "AuthorizationCode",
  "DateTime",
  "ResponseCode",
  "IsoCode",
  "ResponseMessage",
  "ErrorDescription",
  "RRN",
] as const;

const definitiveDeclines = new Set(["03", "05", "14", "51", "54", "57", "61", "62", "65"]);

export function verifyAzulResponse(params: URLSearchParams, key: string, reference: string, amount: number) {
  const received = params.getAll("AuthHash");
  if (received.length !== 1 || !/^[a-f0-9]{128}$/i.test(received[0])) return null;

  // The table and PHP example use IsoCode. The prose spells it ISOCode.
  const values = responseFields.map((name) =>
    name === "IsoCode" ? [...params.getAll(name), ...params.getAll("ISOCode")] : params.getAll(name),
  );
  if (values.some((value) => value.length > 1 || (value[0]?.length ?? 0) > 999)) return null;
  const fields = values.map(([value]) => value ?? "");
  const [order, cents, authorization, date, response, iso, message, error, rrn] = fields;
  if (order !== reference || !/^\d{1,12}$/.test(cents) || Number(cents) !== amount) return null;
  if (!timingSafeEqual(Buffer.from(received[0], "hex"), Buffer.from(azulHash(fields, key), "hex"))) return null;
  if (response.toUpperCase() !== "ISO8583" || !date) return null;
  if (iso === "00" && message.toUpperCase() === "APROBADA" && !error && authorization && /^\d{1,20}$/.test(rrn)) {
    return { status: "paid", rrn } as const;
  }
  if (definitiveDeclines.has(iso) && !authorization) return { status: "declined" } as const;
  return null;
}
