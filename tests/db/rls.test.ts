/**
 * Pruebas de RLS: con cada rol, qué puede y qué no puede leer o escribir.
 */
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, errorOf, TEST_USERS, type Role } from "./harness";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  // Un pedido del cliente y otro de alguien más, creados por el servidor.
  await db.query(`select public.create_order($1::jsonb)`, [
    JSON.stringify({
      customer: { name: "Cliente Uno", phone: "8095550001" },
      delivery: { method: "pickup" },
      items: [{ variant_id: await firstVariantId(), quantity: 1 }],
      user_id: TEST_USERS.customer,
    }),
  ]);
  await db.query(`select public.create_order($1::jsonb)`, [
    JSON.stringify({
      customer: { name: "Otra Persona", phone: "8095550002" },
      delivery: { method: "pickup" },
      items: [{ variant_id: await firstVariantId(), quantity: 2 }],
    }),
  ]);
});

async function firstVariantId(): Promise<string> {
  const r = await db.query<{ id: string }>(`select id from public.product_variants where sku = 'L7-NDP-100'`);
  return r.rows[0].id;
}

async function count(role: Role, sql: string, params: unknown[] = []): Promise<number> {
  return as(db, role, async (tx) => {
    const r = await tx.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params);
    return r.rows[0].n;
  });
}

const ALL_ROLES: Role[] = ["anon", "customer", "wholesale", "cashier", "admin", "owner"];

describe("catálogo público", () => {
  it.each(ALL_ROLES)("%s ve productos activos y precios de detalle", async (role) => {
    expect(await count(role, "select * from public.catalog_products")).toBeGreaterThan(0);
    expect(await count(role, "select retail_price from public.product_variants")).toBeGreaterThan(0);
  });

  it("el público no ve productos desactivados", async () => {
    await db.exec(`update public.products set active = false where slug = 'cedro-real'`);
    try {
      expect(await count("anon", "select * from public.products where slug = 'cedro-real'")).toBe(0);
      expect(await count("anon", "select * from public.catalog_products where slug = 'cedro-real'")).toBe(0);
      expect(
        await count(
          "anon",
          `select pv.* from public.product_variants pv join public.products p on p.id = pv.product_id
           where p.slug = 'cedro-real'`,
        ),
      ).toBe(0);
      expect(await count("admin", "select * from public.products where slug = 'cedro-real'")).toBe(1);
    } finally {
      await db.exec(`update public.products set active = true where slug = 'cedro-real'`);
    }
  });

  it("el público no puede crear ni editar productos", async () => {
    for (const role of ["anon", "customer", "cashier"] as const) {
      const err = await as(db, role, (tx) =>
        errorOf(
          tx
            .query(`update public.product_variants set retail_price = 1 where sku = 'L7-NDP-100' returning id`)
            .then((r) => {
              if (r.rows.length === 0) throw new Error("sin filas");
            }),
        ),
      );
      expect(err, role).not.toBeNull();
    }
  });
});

describe("precios mayoristas", () => {
  it.each(["anon", "customer"] as const)("%s NO ve price_tiers", async (role) => {
    expect(await count(role, "select * from public.price_tiers")).toBe(0);
  });

  it.each(["wholesale", "cashier", "admin", "owner"] as const)("%s ve price_tiers", async (role) => {
    expect(await count(role, "select * from public.price_tiers")).toBeGreaterThan(0);
  });

  it("si el dueño los hace públicos, el visitante los ve", async () => {
    await db.exec(`update public.store_settings set wholesale_public = true`);
    try {
      expect(await count("anon", "select * from public.price_tiers")).toBeGreaterThan(0);
    } finally {
      await db.exec(`update public.store_settings set wholesale_public = false`);
    }
  });

  it("la vista del catálogo no expone precios mayoristas", async () => {
    const cols = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'catalog_products'`,
    );
    const names = cols.rows.map((c) => c.column_name).join(",");
    expect(names).not.toMatch(/tier|cost|wholesale/);
  });
});

describe("pedidos", () => {
  it("anon no lee pedidos", async () => {
    const err = await as(db, "anon", (tx) => errorOf(tx.query("select * from public.orders")));
    expect(err).toMatch(/permission denied/);
  });

  it("anon no puede insertar pedidos directamente", async () => {
    const err = await as(db, "anon", (tx) =>
      errorOf(
        tx.query(
          `insert into public.orders (customer_name, customer_phone, delivery_method, subtotal, total)
           values ('x', '1', 'pickup', 0, 0)`,
        ),
      ),
    );
    expect(err).toMatch(/permission denied/);
  });

  it("anon y clientes no pueden llamar create_order (solo el servidor)", async () => {
    for (const role of ["anon", "customer"] as const) {
      const err = await as(db, role, (tx) => errorOf(tx.query(`select public.create_order('{}'::jsonb)`)));
      expect(err, role).toMatch(/permission denied/);
    }
  });

  it("el cliente solo ve sus propios pedidos", async () => {
    expect(await count("customer", "select * from public.orders")).toBe(1);
    expect(await count("customer", "select * from public.order_items")).toBe(1);
    expect(await count("wholesale", "select * from public.orders")).toBe(0);
  });

  it("cajero y administración ven todos los pedidos", async () => {
    expect(await count("cashier", "select * from public.orders")).toBe(2);
    expect(await count("admin", "select * from public.orders")).toBe(2);
  });

  it("el cajero cambia el estado pero no los montos", async () => {
    await as(db, "cashier", async (tx) => {
      const ok = await tx.query(`update public.orders set status = 'confirmed' returning id`);
      expect(ok.rows.length).toBe(2);
      const events = await tx.query(`select * from public.order_events where status = 'confirmed'`);
      expect(events.rows.length).toBe(2);
    });
    const err = await as(db, "cashier", (tx) => errorOf(tx.query(`update public.orders set total = 1`)));
    expect(err).toMatch(/permission denied/);
  });

  it("nadie borra pedidos", async () => {
    const err = await as(db, "owner", (tx) => errorOf(tx.query(`delete from public.orders`)));
    expect(err).not.toBeNull();
  });
});

describe("usuarios y roles", () => {
  it("el cliente solo ve su propio perfil", async () => {
    expect(await count("customer", "select * from public.profiles")).toBe(1);
    expect(await count("admin", "select * from public.profiles")).toBe(5);
  });

  it("el cliente no puede darse rol de admin ni de cajero", async () => {
    for (const roleCode of ["admin", "cashier", "wholesale"]) {
      const err = await as(db, "customer", (tx) =>
        errorOf(
          tx.query(`insert into public.user_roles (user_id, role_code) values ($1, $2)`, [
            TEST_USERS.customer,
            roleCode,
          ]),
        ),
      );
      expect(err, roleCode).toMatch(/row-level security/);
    }
  });

  it("el admin puede crear cajeros pero NO administradores", async () => {
    await as(db, "admin", async (tx) => {
      await tx.query(`insert into public.user_roles (user_id, role_code) values ($1, 'cashier')`, [
        TEST_USERS.customer,
      ]);
    });
    const err = await as(db, "admin", (tx) =>
      errorOf(
        tx.query(`insert into public.user_roles (user_id, role_code) values ($1, 'admin')`, [TEST_USERS.customer]),
      ),
    );
    expect(err).toMatch(/row-level security/);
  });

  it("el admin no puede quitar roles a otro administrador", async () => {
    const removed = await as(db, "admin", async (tx) => {
      const r = await tx.query(`delete from public.user_roles where user_id = $1 returning *`, [TEST_USERS.owner]);
      return r.rows.length;
    });
    expect(removed).toBe(0);
  });

  it("solo el propietario crea administradores", async () => {
    await as(db, "owner", async (tx) => {
      await tx.query(`insert into public.user_roles (user_id, role_code) values ($1, 'admin')`, [TEST_USERS.customer]);
      const audit = await tx.query(`select * from public.audit_log where table_name = 'user_roles' and actor_id = $1`, [
        TEST_USERS.owner,
      ]);
      expect(audit.rows.length).toBe(1);
    });
  });

  it("no se puede quitar el último propietario", async () => {
    const err = await as(db, "owner", (tx) =>
      errorOf(tx.query(`delete from public.user_roles where role_code = 'owner'`)),
    );
    expect(err).toMatch(/al menos un propietario/);
  });

  it("un usuario no puede activarse/desactivarse a sí mismo ni cambiar su correo", async () => {
    const err1 = await as(db, "customer", (tx) =>
      errorOf(tx.query(`update public.profiles set active = false where id = $1`, [TEST_USERS.customer])),
    );
    expect(err1).toMatch(/Permiso denegado/);
    const err2 = await as(db, "customer", (tx) =>
      errorOf(tx.query(`update public.profiles set email = 'x@y.z' where id = $1`, [TEST_USERS.customer])),
    );
    expect(err2).toMatch(/permission denied/);
  });

  it("el admin no puede desactivar al propietario", async () => {
    const err = await as(db, "admin", (tx) =>
      errorOf(tx.query(`update public.profiles set active = false where id = $1`, [TEST_USERS.owner])),
    );
    expect(err).toMatch(/Solo el propietario/);
  });

  it("un usuario desactivado pierde sus permisos", async () => {
    await db.query(`update public.profiles set active = false where id = $1`, [TEST_USERS.admin]);
    try {
      expect(await count("admin", "select * from public.price_tiers")).toBe(0);
      expect(await count("admin", "select * from public.orders")).toBe(0);
    } finally {
      await db.query(`update public.profiles set active = true where id = $1`, [TEST_USERS.admin]);
    }
  });

  it("permiso fino: un cajero con 'editar_precios' puede cambiar precios", async () => {
    const before = await as(db, "cashier", (tx) =>
      errorOf(
        tx.query(`update public.price_tiers set unit_price = 1 returning id`).then((r) => {
          if (r.rows.length === 0) throw new Error("sin filas");
        }),
      ),
    );
    expect(before).not.toBeNull();

    await db.query(`insert into public.user_permissions (user_id, permission_code) values ($1, 'editar_precios')`, [
      TEST_USERS.cashier,
    ]);
    try {
      const n = await as(db, "cashier", async (tx) => {
        const r = await tx.query(`update public.price_tiers set unit_price = 1 returning id`);
        return r.rows.length;
      });
      expect(n).toBeGreaterThan(0);
    } finally {
      await db.query(`delete from public.user_permissions where user_id = $1`, [TEST_USERS.cashier]);
    }
  });
});

describe("configuración y auditoría", () => {
  it("solo quien tiene gestionar_tienda cambia la configuración", async () => {
    const cashier = await as(db, "cashier", async (tx) => {
      const r = await tx.query(`update public.theme_settings set preset = 'x' returning id`);
      return r.rows.length;
    });
    expect(cashier).toBe(0);
    const admin = await as(db, "admin", async (tx) => {
      const r = await tx.query(`update public.theme_settings set preset = 'dorado' returning id`);
      return r.rows.length;
    });
    expect(admin).toBe(1);
  });

  it("cambiar un precio queda en la auditoría con su autor", async () => {
    await as(db, "admin", async (tx) => {
      await tx.query(`update public.product_variants set retail_price = 7000 where sku = 'L7-NDP-100'`);
      const r = await tx.query<{ actor_id: string }>(
        `select actor_id from public.audit_log where table_name = 'product_variants' and action = 'UPDATE'`,
      );
      expect(r.rows.at(-1)?.actor_id).toBe(TEST_USERS.admin);
    });
  });

  it("cambiar precios exige editar_precios aunque pueda gestionar productos", async () => {
    await db.query(
      `delete from public.role_permissions where role_code = 'admin' and permission_code = 'editar_precios'`,
    );
    try {
      const err = await as(db, "admin", (tx) =>
        errorOf(tx.query(`update public.product_variants set retail_price = 1 where sku = 'L7-NDP-100'`)),
      );
      expect(err).toMatch(/editar_precios/);
    } finally {
      await db.query(`insert into public.role_permissions values ('admin', 'editar_precios')`);
    }
  });

  it.each(["anon", "customer", "cashier"] as const)("%s no lee la auditoría", async (role) => {
    if (role === "anon") {
      const err = await as(db, role, (tx) => errorOf(tx.query("select * from public.audit_log")));
      expect(err).toMatch(/permission denied/);
    } else {
      expect(await count(role, "select * from public.audit_log")).toBe(0);
    }
  });

  it("nadie escribe en la auditoría directamente", async () => {
    const err = await as(db, "owner", (tx) =>
      errorOf(tx.query(`insert into public.audit_log (action, table_name) values ('INSERT', 'x')`)),
    );
    expect(err).toMatch(/permission denied/);
  });

  it("nadie lee los registros de límite de intentos", async () => {
    const err = await as(db, "owner", (tx) => errorOf(tx.query("select * from public.rate_limit_hits")));
    expect(err).toMatch(/permission denied/);
  });
});
