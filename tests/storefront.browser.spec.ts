import { test, expect, type Page } from "@playwright/test";

async function mockCatalog(page: Page) {
  const requests: URL[] = [];
  await page.route("**/functions/v1/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/categories")) {
      await route.fulfill({ json: [{ name: "Tops" }, { name: "Pantalones" }] });
      return;
    }
    if (url.pathname.endsWith("/catalog/facets")) {
      await route.fulfill({
        json: {
          sizes: ["G", "M", "CH"],
          colors: [{ name: "Café", hex: "#70513e" }],
          categories: [
            { name: "Tops", slug: "tops" },
            { name: "Pantalones", slug: "pantalones" },
          ],
        },
      });
      return;
    }
    if (url.pathname.endsWith("/products")) {
      requests.push(url);
      await route.fulfill({
        json: {
          items: [
            {
              id: "hoodie",
              name: "Hoodie de prueba",
              slug: "hoodie-prueba",
              salePrice: "1999",
              description: "Prenda de prueba",
              images: [{ url: "/images/editorial/alo-coffee.webp" }],
              categories: [{ category: { name: "Tops" } }],
              variants: [
                {
                  id: "variant",
                  size: "M",
                  color: "Café",
                  colorHex: "#70513e",
                  stock: 3,
                },
              ],
            },
          ],
          total: 2,
          pages: 2,
        },
      });
      return;
    }
    await route.continue();
  });
  return requests;
}

async function applyFilters(page: Page) {
  await page.getByRole("button", { name: /^Filtrar productos/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Categoría", { exact: true }).selectOption("Tops");
  await dialog.getByLabel("Desde", { exact: true }).fill("500");
  await dialog.getByLabel("Hasta", { exact: true }).fill("2500");
  await dialog.getByText("M", { exact: true }).click();
  await dialog.getByRole("checkbox", { name: "Café", exact: true }).check();
  await dialog.getByRole("button", { name: "APLICAR FILTROS" }).click();
  await expect(
    page.getByRole("button", { name: "Filtrar productos, 5 filtros activos" })
  ).toBeVisible();
}

const FILTERED = "categoria=tops&min=500&max=2500&talla=M&color=Caf%C3%A9";

for (const width of [375, 768, 1440]) {
  test(`storefront navigation and layout at ${width}px`, async ({
    page,
  }, testInfo) => {
    // Full journey (catalog, filters, search, bag, PDP, skip link): give it
    // room when other specs share the dev server.
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height: 900 });
    const requests = await mockCatalog(page);
    const requested = (search: string) =>
      expect
        .poll(() => requests.some((url) => url.search === search))
        .toBe(true);
    await page.goto("/catalogo");
    const header = page.locator("header");
    const logo = header.getByRole("link", { name: "Lowkey Saints, inicio" });
    const selectNav = async (name: string) => {
      if (width < 1024)
        await header.getByRole("button", { name: "Abrir menú" }).click();
      await header.getByRole("link", { name, exact: true }).click();
    };
    await expect(
      page.getByRole("heading", { name: "Hoodie de prueba" })
    ).toBeVisible();

    // Filters live in the URL, so the view can be shared and restored.
    await applyFilters(page);
    await expect(page).toHaveURL(new RegExp(`/catalogo\\?${FILTERED}$`));
    await requested(
      "?page=1&sort=recientes&category=tops&min=500&max=2500&size=M&color=Caf%C3%A9"
    );
    await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await expect(page).toHaveURL(/pagina=2$/);
    await expect
      .poll(() => requests.at(-1)?.searchParams.get("page"))
      .toBe("2");
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/catalogo\\?${FILTERED}$`));

    // Each applied filter is a chip that removes just that filter.
    await page.getByRole("button", { name: "Quitar filtro: Talla M" }).click();
    await expect(
      page.getByRole("button", { name: "Filtrar productos, 4 filtros activos" })
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Filtrar productos, 4 filtros activos" })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Tops" })).toBeVisible();

    // Header categories link straight to a filtered catalog.
    await selectNav("Pantalones");
    await expect(page).toHaveURL(/\/catalogo\?categoria=pantalones$/);
    await requested("?page=1&sort=recientes&category=pantalones");
    if (width < 1024)
      await expect(
        header.getByRole("button", { name: "Abrir menú" })
      ).toHaveAttribute("aria-expanded", "false");
    else
      await expect(
        header.getByRole("link", { name: "Pantalones", exact: true })
      ).toHaveAttribute("aria-current", "page");

    // Search goes to the catalog with ?q=.
    await header.getByRole("button", { name: "Buscar productos" }).click();
    const search = page.getByRole("dialog", { name: "Buscar productos" });
    await search.getByRole("searchbox").fill("hoodie");
    await search.getByRole("searchbox").press("Enter");
    await expect(page).toHaveURL(/\/catalogo\?q=hoodie$/);
    await requested("?page=1&sort=recientes&q=hoodie");
    await expect(
      page.getByRole("heading", { name: "Resultados para “hoodie”" })
    ).toBeVisible();

    await logo.click();
    await expect(page).toHaveURL(/\/$/);
    await page
      .getByRole("link", { name: "VER COLECCIÓN", exact: true })
      .click();
    await expect(page).toHaveURL(/\/catalogo$/);
    await requested("?page=1&sort=recientes");

    await header.getByRole("button", { name: "Bolsa", exact: true }).click();
    await expect(page.getByText("Tu bolsa está vacía.")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.goto("/bolsa");
    await selectNav("Tops");
    await expect(page).toHaveURL(/\/catalogo\?categoria=tops$/);
    await expect(page.locator("#catalogo")).toHaveAttribute(
      "aria-busy",
      "false"
    );
    await page
      .getByRole("link", { name: "Ver Hoodie de prueba", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Hoodie de prueba" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Agregar a la bolsa" }).click();
    await expect(page.getByRole("dialog", { name: /Tu bolsa/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("cart-storage") || "{}").items
              ?.length
        )
      )
      .toBe(1);
    await header.getByRole("button", { name: "Bolsa, 1 artículo" }).click();
    await page.getByRole("link", { name: "Finalizar pedido" }).click();
    await expect(page).toHaveURL(/\/bolsa$/);
    await selectNav("Inicio");
    await expect(page).toHaveURL(/\/$/);

    // Keyboard users can jump past the header.
    // (In dev, Next's own indicator can take the first Tab, so focus directly
    // after checking the link comes first.)
    await page.goto("/");
    const skip = page.getByRole("link", { name: "Saltar al contenido" });
    expect(
      await page.evaluate(
        () =>
          document.querySelector<HTMLElement>("body a[href], body button")
            ?.textContent
      )
    ).toBe("Saltar al contenido");
    await expect(skip).not.toBeInViewport();
    await skip.focus();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.locator("#contenido")).toBeFocused();

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
      )
      .toBe(true);
    await expect
      .poll(() =>
        page
          .locator(".store-hero img")
          .evaluateAll((images) =>
            images.every(
              (image) =>
                (image as HTMLImageElement).complete &&
                (image as HTMLImageElement).naturalWidth > 0
            )
          )
      )
      .toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`storefront-${width}.png`),
      fullPage: true,
    });
  });
}

test("quick view adds the selected size to the bag", async ({ page }) => {
  await mockCatalog(page);
  await page.route(
    "**/functions/v1/api/v1/products/hoodie-prueba",
    async (route) => {
      await route.fulfill({
        json: {
          id: "hoodie",
          name: "Hoodie de prueba",
          slug: "hoodie-prueba",
          salePrice: "1999",
          description: "Prenda de prueba",
          images: [{ url: "/images/editorial/alo-coffee.webp" }],
          categories: [{ category: { name: "Tops" } }],
          variants: [
            {
              id: "variant",
              size: "M",
              color: "Café",
              colorHex: "#70513e",
              sku: "HOODIE-M",
              stock: 3,
              version: 1,
              isArchived: false,
            },
          ],
        },
      });
    }
  );
  await page.goto("/catalogo");
  await page
    .getByRole("button", { name: "Vista rápida de Hoodie de prueba" })
    .click();
  const quickView = page.getByRole("dialog", { name: "Hoodie de prueba" });
  const add = quickView.getByRole("button", { name: /Elige una talla/ });
  await expect(add).toBeDisabled();
  await quickView.getByRole("button", { name: "M", exact: true }).click();
  await quickView.getByRole("button", { name: /Agregar a la bolsa/ }).click();
  await expect(quickView).toBeHidden();
  const drawer = page.getByRole("dialog", { name: /Tu bolsa/ });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText("Hoodie de prueba")).toBeVisible();
});
