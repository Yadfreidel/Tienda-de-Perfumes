import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import { verifyAzulResponse } from "./azul-signature";

const key = "test-auth-key";
const fields = {
  OrderNumber: "42",
  Amount: "0000250000",
  AuthorizationCode: "123456",
  DateTime: "20261207103000",
  ResponseCode: "ISO8583",
  IsoCode: "00",
  ResponseMessage: "APROBADA",
  ErrorDescription: "",
  RRN: "123456789012",
};

function response(overrides = {}) {
  const values = { ...fields, ...overrides };
  const signed = Buffer.from(Object.values(values).join("") + key, "utf16le");
  return new URLSearchParams({ ...values, AuthHash: createHmac("sha512", key).update(signed).digest("hex") });
}

it("verifica aprobaciones y rechazos definitivos firmados", () => {
  expect(verifyAzulResponse(response(), key, "42", 250000)).toEqual({ status: "paid", rrn: fields.RRN });
  expect(
    verifyAzulResponse(
      response({ IsoCode: "51", ResponseMessage: "DECLINADA", AuthorizationCode: "" }),
      key,
      "42",
      250000,
    ),
  ).toEqual({ status: "declined" });
});

it("mantiene pendiente una cancelación sin firma, resultados inciertos y respuestas inválidas", () => {
  expect(verifyAzulResponse(new URLSearchParams(), key, "42", 250000)).toBeNull();
  expect(verifyAzulResponse(response({ IsoCode: "91" }), key, "42", 250000)).toBeNull();
  expect(verifyAzulResponse(response(), key, "43", 250000)).toBeNull();
  expect(verifyAzulResponse(response(), key, "42", 250001)).toBeNull();
  const altered = response();
  altered.set("RRN", "111111111111");
  expect(verifyAzulResponse(altered, key, "42", 250000)).toBeNull();
  const duplicate = response();
  duplicate.append("IsoCode", "51");
  expect(verifyAzulResponse(duplicate, key, "42", 250000)).toBeNull();
});
