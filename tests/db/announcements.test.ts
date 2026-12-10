import { randomUUID } from "node:crypto";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, expect, it } from "vitest";
import { as, become, createTestDb, errorOf, TEST_USERS } from "./harness";

let db: PGlite;
beforeAll(async () => {
  db = await createTestDb();
});

async function candidate(tx: Transaction, seen: string[] = []) {
  const { rows } = await tx.query<{ ad: { id: string; price: number; compareAt: number; destination: string } | null }>(
    "select public.next_announcement($1) as ad",
    [seen],
  );
  return rows[0].ad;
}

it("conserva el guardado normal y publica la oferta con anuncio en una transacción idempotente", async () => {
  await as(db, "admin", async (tx) => {
    const request = randomUUID();
    const input = {
      name: "Perfume para prueba de anuncio",
      gender: "unisex",
      active: true,
      variants: [
        {
          sku: "QA-AD",
          kind: "bottle",
          size_ml: 100,
          retail_price: 2500,
          compare_at_price: 3000,
          initial_units: 1,
          initial_unit_cost: 1000,
        },
      ],
    };
    await tx.query("select public.save_product_with_inventory($1, $2)", [
      { ...input, name: "Perfume sin anuncio", variants: [{ ...input.variants[0], sku: "QA-NO-AD" }] },
      randomUUID(),
    ]);
    expect(await candidate(tx)).toBeNull();

    for (let i = 0; i < 2; i++) {
      await tx.query("select public.save_product_with_announcement($1, $2, $3)", [input, request, "QA-AD"]);
    }
    const { rows: ads } = await tx.query<{ id: string; variant_id: string }>(
      "select id, variant_id from public.announcements",
    );
    expect(ads).toHaveLength(1);
    const { id, variant_id } = ads[0];
    const { rows } = await tx.query("select id from public.stock_lots where variant_id = $1", [variant_id]);
    expect(rows).toHaveLength(1);
    const external = randomUUID();
    await tx.query(
      `insert into public.announcements
      (id, title, image_url, destination, button_label, starts_at, created_at, status)
      values ($1, 'Promoción externa', '/limen7-hero.webp', 'https://example.com/promo',
        'Más información', now(), now() + interval '1 minute', 'published')`,
      [external],
    );
    await become(tx, "anon");
    expect(await candidate(tx)).toMatchObject({
      id,
      price: 2500,
      compareAt: 3000,
      destination: "/producto/perfume-para-prueba-de-anuncio?presentacion=" + variant_id,
    });
    expect(await candidate(tx, [id])).toMatchObject({ id: external, destination: "https://example.com/promo" });
    await become(tx, "admin");
    await tx.query("update public.announcements set status = 'paused' where id = $1", [id]);
    expect(await candidate(tx)).toMatchObject({ id: external });
    expect(
      (await tx.query("select retail_price, compare_at_price from public.product_variants where id = $1", [variant_id]))
        .rows,
    ).toEqual([{ retail_price: "2500.00", compare_at_price: "3000.00" }]);
    await tx.query("update public.announcements set status = 'paused' where id = $1", [external]);
    expect(await candidate(tx)).toBeNull();
    await tx.query("update public.announcements set status = 'published' where id = $1", [id]);
    await tx.query("update public.product_variants set retail_price = 2800 where id = $1", [variant_id]);
    expect(await candidate(tx)).toMatchObject({ id, price: 2800 });
    await tx.query("update public.product_variants set compare_at_price = null where id = $1", [variant_id]);
    expect(await candidate(tx)).toBeNull();
    await tx.query("update public.product_variants set compare_at_price = 3000 where id = $1", [variant_id]);
    await tx.query("select public.adjust_stock($1, -1, 'conteo')", [variant_id]);
    await become(tx, "anon");
    expect(await candidate(tx)).toBeNull();
  });
});

it("revierte el producto si falla la creación del anuncio", async () => {
  const input = {
    name: "Producto de guardado fallido",
    gender: "unisex",
    active: true,
    variants: [{ sku: "QA-AD-FAIL", kind: "bottle", size_ml: 100, retail_price: 2500 }],
  };
  await as(db, "admin", async (tx) => {
    await tx.exec("savepoint invalid_offer");
    expect(
      await errorOf(
        tx.query("select public.save_product_with_announcement($1, $2, $3)", [input, randomUUID(), "QA-AD-FAIL"]),
      ),
    ).toMatch(/invalid_announcement_offer/);
    await tx.exec("rollback to savepoint invalid_offer");
    expect((await tx.query("select id from public.products where name = $1", [input.name])).rows).toHaveLength(0);
  });
});

it("mantiene anuncios a precio normal y admite publicidad sin enlace sin perder las vistas", async () => {
  await as(db, "admin", async (tx) => {
    const product = randomUUID();
    const offer = randomUUID();
    const publicity = randomUUID();
    const { rows: variants } = await tx.query<{ id: string }>(
      "select id from public.product_variants where compare_at_price > retail_price and public.variant_available(id) >= 1 limit 1",
    );
    const variant = variants[0].id;
    await tx.query(
      `insert into public.announcements
      (id, title, variant_id, offer_linked, requires_discount, button_label, starts_at, status, created_at)
      values ($1, 'Producto', $3, true, false, 'Ver producto', now(), 'published', now() - interval '1 day'),
             ($2, 'Oferta', $3, true, true, 'Ver oferta', now(), 'published', now() - interval '2 days')`,
      [product, offer, variant],
    );
    await tx.query(
      `insert into public.announcements
      (id, title, image_url, destination, starts_at, status)
      values ($1, 'Publicidad', '/limen7-hero.webp', 'https://example.com/evento', now(), 'published')`,
      [publicity],
    );
    await become(tx, "anon");
    expect(await candidate(tx)).toMatchObject({ id: product, label: "Ver oferta" });
    expect(await candidate(tx, [product])).toMatchObject({ id: offer });
    expect(await candidate(tx, [product, offer])).toMatchObject({
      id: publicity,
      destination: "https://example.com/evento",
    });
    await become(tx, "customer");
    await tx.query("insert into public.announcement_views (announcement_id) values ($1)", [publicity]);
    await become(tx, "admin");
    await tx.query("update public.product_variants set compare_at_price = null where id = $1", [variant]);
    await tx.query("update public.announcements set destination = null where id = $1", [publicity]);
    await become(tx, "anon");
    expect(await candidate(tx)).toMatchObject({ id: publicity, destination: null });
    expect(await candidate(tx, [publicity])).toMatchObject({ id: product, label: "Ver producto", compareAt: null });
    expect(await candidate(tx, [publicity, product])).toBeNull();
    expect((await tx.query("select id from public.announcements where id = $1", [offer])).rows).toHaveLength(0);
    await become(tx, "customer");
    expect(await candidate(tx, [product])).toBeNull();
  });
});

it("respeta borrador, programación, edición, vigencia, archivo e historial por cuenta", async () => {
  await as(db, "admin", async (tx) => {
    const id = randomUUID();
    const older = randomUUID();
    await tx.query(
      `
      insert into public.announcements (id, title, image_url, destination, created_at)
      values ($1, 'Nuevo', '/limen7-hero.webp', '/catalogo', now()),
             ($2, 'Anterior', '/limen7-hero.webp', '/catalogo', now() - interval '1 day')
    `,
      [id, older],
    );
    expect(await candidate(tx)).toBeNull();
    await tx.query("update public.announcements set status = 'published', starts_at = now() + interval '1 day'");
    expect(await candidate(tx)).toBeNull();
    await tx.query("update public.announcements set starts_at = now() - interval '2 days', title = 'Editado'");
    expect(await candidate(tx)).toMatchObject({ id, destination: "/catalogo" });
    expect(await candidate(tx, [id])).toMatchObject({ id: older });
    await become(tx, "customer");
    await tx.query("insert into public.announcement_views (announcement_id) values ($1) on conflict do nothing", [id]);
    await tx.query("insert into public.announcement_views (announcement_id) values ($1) on conflict do nothing", [id]);
    expect(await candidate(tx)).toMatchObject({ id: older });
    expect((await tx.query("update public.announcements set title = 'Alterado' returning id")).rows).toHaveLength(0);
    await tx.exec("savepoint forbidden_write");
    expect(await errorOf(tx.query("insert into public.announcements (title) values ('Sin permiso')"))).toMatch(
      /row-level security/,
    );
    await tx.exec("rollback to savepoint forbidden_write");
    expect(
      await errorOf(tx.query("insert into public.announcement_views values ($1, $2)", [TEST_USERS.wholesale, older])),
    ).toMatch(/row-level security/);
    await tx.exec("rollback to savepoint forbidden_write");
    await become(tx, "wholesale");
    expect(await candidate(tx)).toMatchObject({ id });
    expect((await tx.query("select * from public.announcement_views")).rows).toHaveLength(0);
    await become(tx, "admin");
    await tx.query("update public.announcements set status = 'archived' where id = $1", [id]);
    await tx.query("update public.announcements set ends_at = now() - interval '1 second' where id = $1", [older]);
    await become(tx, "anon");
    expect(await candidate(tx)).toBeNull();
    expect((await tx.query("select id from public.announcements")).rows).toHaveLength(0);
  });
});
