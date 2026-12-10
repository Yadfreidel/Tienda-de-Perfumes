import { expect, test } from "@playwright/test";

const ad = {
  id: "80000000-0000-4000-8000-000000000001",
  title: "Oferta de verificación",
  body: "Presentación de 50 ml",
  image: "/limen7-hero.webp",
  label: "Ver oferta",
  destination: "/catalogo?categoria=prueba",
  price: 2500,
  compareAt: 3000,
  endsAt: null,
};

test("muestra el anuncio una vez y restaura el foco al cerrar con Escape", async ({ page }, info) => {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  let selections = 0;
  await page.route("**/api/anuncios", async (route) => {
    await ready;
    selections++;
    const data = route.request().postDataJSON();
    await route.fulfill({ json: { account: null, ad: data.guest.includes(ad.id) ? null : ad } });
  });
  await page.goto("/");
  const cart = page.getByTestId("cart-button").filter({ visible: true }).first();
  await cart.focus();
  release();
  const dialog = page.getByRole("dialog", { name: ad.title });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cerrar anuncio" })).toBeFocused();
  await expect(dialog.getByRole("link", { name: "Ver oferta" })).toBeVisible();
  const image = await dialog.locator("img").boundingBox();
  const title = await dialog.getByRole("heading").boundingBox();
  if (info.project.name.startsWith("movil")) expect(image!.y + image!.height).toBeLessThan(title!.y);
  else expect(image!.x + image!.width).toBeLessThan(title!.x);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(cart).toBeFocused();
  expect(selections).toBe(1);
  const checked = page.waitForResponse((response) => response.url().endsWith("/api/anuncios"));
  await page.reload();
  await checked;
  await expect(dialog).toHaveCount(0);
  expect(selections).toBe(2);
});

test("la llamada a la acción navega dentro de la tienda sin abrir otro anuncio", async ({ page }) => {
  let selections = 0;
  await page.route("**/api/anuncios", async (route) => {
    selections++;
    await route.fulfill({ json: { account: null, ad } });
  });
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: ad.title });
  await dialog.getByRole("link", { name: "Ver oferta" }).click();
  await expect(page).toHaveURL(/\/catalogo\?categoria=prueba/);
  await expect(dialog).toHaveCount(0);
  expect(selections).toBe(1);
});

test("la publicidad informativa se cierra sin enlace y no se repite", async ({ page }) => {
  await page.route("**/api/anuncios", async (route) => {
    const { guest } = route.request().postDataJSON();
    await route.fulfill({
      json: {
        account: null,
        ad: guest.includes(ad.id) ? null : { ...ad, destination: null, price: null, compareAt: null },
      },
    });
  });
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: ad.title });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cerrar anuncio" }).click();
  await expect(dialog).toHaveCount(0);
  const selected = page.waitForResponse((response) => response.url().endsWith("/api/anuncios"));
  await page.reload();
  expect((await (await selected).json()).ad).toBeNull();
  await expect(dialog).toHaveCount(0);
});

test("un anuncio abierto se retira al finalizar su vigencia", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-10T12:00:00.000Z") });
  await page.route("**/api/anuncios", (route) =>
    route.fulfill({ json: { account: null, ad: { ...ad, endsAt: "2026-12-10T12:01:00.000Z" } } }),
  );
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: ad.title });
  await expect(dialog).toBeVisible();
  await page.clock.fastForward(60_000);
  await expect(dialog).toHaveCount(0);
});

test("el checkout omite anuncios y la tienda sigue operativa si falla la API", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/api/anuncios", async (route) => {
    requests.push(route.request().url());
    await route.fulfill({ status: 503 });
  });
  await page.goto("/carrito");
  await expect(page.getByRole("heading", { name: "Finalizar pedido" })).toBeVisible();
  expect(requests).toHaveLength(0);
  const checked = page.waitForResponse((response) => response.url().endsWith("/api/anuncios"));
  await page.goto("/");
  expect((await checked).status()).toBe(503);
  await expect(page.getByRole("dialog", { name: ad.title })).toHaveCount(0);
  await expect(page.getByTestId("cart-button").filter({ visible: true }).first()).toBeVisible();
});

test("el historial anónimo se envía al iniciar sesión y la cuenta conserva las vistas", async ({
  page,
  browser,
  baseURL,
}) => {
  const account = "80000000-0000-4000-8000-000000000002";
  const nextAd = { ...ad, id: "80000000-0000-4000-8000-000000000003", title: "Campaña siguiente" };
  const seen = new Set<string>();
  let signedIn = false;
  const respond: Parameters<typeof page.route>[1] = async (route) => {
    const data = route.request().postDataJSON();
    if (signedIn) {
      for (const id of data.guest ?? []) seen.add(id);
      for (const id of data.viewed ?? []) seen.add(id);
    }
    const candidate = data.select
      ? [ad, nextAd].find(({ id }) => !(data.guest ?? []).includes(id) && !seen.has(id))
      : null;
    await route.fulfill({ json: { account: signedIn ? account : null, ad: candidate ?? null } });
  };
  await page.route("**/api/anuncios", respond);
  await page.goto("/");
  await page.getByRole("button", { name: "Seguir explorando" }).click();
  signedIn = true;
  await page.reload();
  await expect(page.getByRole("dialog", { name: nextAd.title })).toBeVisible();
  await expect.poll(() => [...seen]).toEqual([ad.id, nextAd.id]);

  const otherBrowser = await browser.newContext({ baseURL });
  try {
    const otherPage = await otherBrowser.newPage();
    await otherPage.route("**/api/anuncios", respond);
    const selected = otherPage.waitForResponse((response) => response.url().endsWith("/api/anuncios"));
    await otherPage.goto("/");
    expect(await (await selected).json()).toMatchObject({ account, ad: null });
    await expect(otherPage.getByRole("dialog")).toHaveCount(0);
  } finally {
    await otherBrowser.close();
  }
});
