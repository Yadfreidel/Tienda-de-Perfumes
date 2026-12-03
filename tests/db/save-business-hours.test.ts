import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, errorOf } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});

const hours = {
  weekly: [
    { weekday: 1, opens_at: "08:00", closes_at: "12:00" },
    { weekday: 1, opens_at: "14:00", closes_at: "18:00" },
  ],
  special: [{ date: "2026-12-31", label: "Fin de año", closed: false, shifts: [{ opens: "09:00", closes: "12:00" }] }],
};
const call = `select public.save_business_hours($1::jsonb)`;

describe("save_business_hours", () => {
  it("el admin reemplaza turnos y días especiales", async () => {
    await as(db, "admin", async (tx) => {
      await tx.query(call, [JSON.stringify(hours)]);
      const w = await tx.query<{ n: number }>(`select count(*)::int as n from public.business_hours`);
      expect(w.rows[0].n).toBe(2);
      const s = await tx.query<{ label: string; closed: boolean }>(`select label, closed from public.special_days`);
      expect(s.rows).toEqual([{ label: "Fin de año", closed: false }]);
    });
  });

  it("si un turno es inválido no cambia nada", async () => {
    await as(db, "admin", async (tx) => {
      const before = await tx.query<{ n: number }>(`select count(*)::int as n from public.business_hours`);
      await tx.query("savepoint s");
      const bad = { weekly: [{ weekday: 2, opens_at: "18:00", closes_at: "09:00" }], special: [] };
      expect(await errorOf(tx.query(call, [JSON.stringify(bad)]))).not.toBeNull();
      await tx.query("rollback to savepoint s");
      const after = await tx.query<{ n: number }>(`select count(*)::int as n from public.business_hours`);
      expect(after.rows[0].n).toBe(before.rows[0].n);
    });
  });

  for (const role of ["cashier", "customer", "anon"] as const) {
    it(`${role} no puede guardar el horario`, async () => {
      await as(db, role, async (tx) => {
        expect(await errorOf(tx.query(call, [JSON.stringify(hours)]))).not.toBeNull();
      });
    });
  }
});
