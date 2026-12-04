import { expect, test } from "@playwright/test";

/** Pruebas de humo de la tienda. Corren en 375 px y 1440 px (ver playwright.config.ts). */

test.describe("Tienda", () => {
  test("inicio carga con encabezado, carrito y WhatsApp", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "es-DO");
    await expect(page.getByTestId("cart-button").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Escríbenos por WhatsApp" })).toBeVisible();
  });

  test("sin desbordamiento horizontal", async ({ page }) => {
    for (const path of ["/", "/catalogo", "/carrito", "/contacto", "/politicas", "/ingresar"]) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, path).toBeLessThanOrEqual(1);
    }
  });

  test("menú inferior solo en móvil", async ({ page }, info) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Menú inferior" });
    if (info.project.name.startsWith("movil")) await expect(nav).toBeVisible();
    else await expect(nav).toBeHidden();
  });

  test("carrito vacío muestra mensaje", async ({ page }) => {
    await page.goto("/carrito");
    await expect(page.getByRole("heading", { name: /carrito está vacío/i })).toBeVisible();
  });

  test("mayoreo invita a solicitar cuenta a quien no es mayorista", async ({ page }) => {
    await page.goto("/mayoreo");
    await expect(page.getByRole("heading", { name: "Mayoreo", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Solicitar cuenta mayorista" })).toBeVisible();
  });

  test("rutas privadas piden iniciar sesión", async ({ page }) => {
    for (const path of [
      "/panel",
      "/pedidos",
      "/inventario/productos",
      "/inventario/existencias",
      "/inventario/compras",
      "/inventario/costos",
      "/inventario/importar",
      "/pos",
      "/pos/caja",
      "/pos/facturas",
      "/clientes",
      "/clientes/solicitudes",
      "/clientes/cuentas-por-cobrar",
      "/mayoreo/solicitud",
      "/admin/usuarios",
      "/cuenta",
    ]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/ingresar\?next=/);
    }
  });

  test("objetivos táctiles de al menos 44 px en el menú inferior", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("movil"), "solo móvil");
    await page.goto("/");
    const links = page.getByRole("navigation", { name: "Menú inferior" }).getByRole("link");
    for (const box of await links.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
      expect(box).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe("Flujo de compra (requiere catálogo con productos)", () => {
  test("agregar al carrito y ver subtotal", async ({ page }) => {
    await page.goto("/catalogo");
    const first = page.locator('a[href^="/producto/"]').first();
    test.skip((await first.count()) === 0, "catálogo vacío: configura Supabase y carga el seed");
    await first.click();
    await expect(page).toHaveURL(/\/producto\//);
    await page
      .getByRole("button", { name: /agregar/i })
      .first()
      .click();
    await page.goto("/carrito");
    await expect(page.getByTestId("cart-line")).toHaveCount(1);
    await expect(page.getByTestId("checkout-subtotal")).toContainText("RD$");
  });
});

test.describe("Stock en la tienda (requiere el seed)", () => {
  test("un producto agotado muestra la etiqueta y el formulario de aviso", async ({ page }) => {
    // "cedro" también aparece en las notas de otros perfumes: se elige la tarjeta por nombre.
    await page.goto("/catalogo?q=cedro%20real");
    const card = page.getByTestId("product-card").filter({ hasText: "Cedro Real" }).first();
    test.skip((await card.count()) === 0, "catálogo vacío: configura Supabase y carga el seed");
    await expect(card.getByTestId("sold-out")).toBeVisible();
    await card.getByRole("link", { name: "Avísame" }).click();
    await expect(page.getByText("Avísame cuando llegue")).toBeVisible();
    await expect(page.getByRole("button", { name: /agregar al carrito/i })).toHaveCount(0);
  });
});
