import { test, expect } from "@playwright/test";

for (const width of [375, 1440]) {
  test(`catalog skeleton lifecycle and reduced motion at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/functions/v1/api/v1/products?**", async (route) => {
      await pending;
      await route.fulfill({ json: { items: [], pages: 1, total: 0 } });
    });
    await page.route("**/functions/v1/api/v1/categories", (route) =>
      route.fulfill({ json: [] })
    );
    await page.goto("/catalogo");
    const skeleton = page.locator(".catalog-skeleton-grid");
    await expect(skeleton).toHaveAttribute("role", "status");
    await expect(skeleton).toHaveText("Cargando productos…");
    await expect(skeleton.locator(".catalog-skeleton")).toHaveCount(8);
    await expect(skeleton.locator(".catalog-skeleton svg")).toHaveCount(8);
    await expect(page.locator("#catalogo .saints-loader")).toHaveCount(0);
    await skeleton.scrollIntoViewIfNeeded();
    const media = skeleton.locator(".catalog-skeleton__media").first();
    await expect(media).toHaveCSS("animation-name", "catalog-shimmer");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(media).toHaveCSS("animation-name", "none");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`skeleton-${width}.png`),
    });
    release();
    await expect(skeleton).toHaveCount(0);
    await expect(page.getByText("No hay productos disponibles")).toBeVisible();
  });
}

test("inline loader ends on failure and permits retry", async ({
  page,
}, testInfo) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/functions/v1/api/v1/unsubscribe", async (route) => {
    await pending;
    await route.fulfill({
      status: 500,
      json: { error: "No se pudo cancelar" },
    });
  });
  await page.goto("/baja?token=00000000-0000-4000-8000-000000000000");
  const button = page.getByRole("button", { name: "Confirmar baja" });
  const before = await button.boundingBox();
  await button.click();
  const busy = page.getByRole("button", { name: "Cancelando avisos…" });
  try {
    await expect(busy).toBeDisabled();
    await expect(busy.locator(".circle-loader")).toBeVisible();
    expect((await busy.boundingBox())?.height).toBe(before?.height);
    await page.screenshot({ path: testInfo.outputPath("loader-inline.png") });
  } finally {
    release();
  }
  await expect(button).toBeEnabled();
  await expect(page.locator(".saints-loader")).toHaveCount(0);
});

test("unsubscribe page without a token explains where to go", async ({
  page,
}) => {
  await page.goto("/baja");
  await expect(page.getByText("Cancelar avisos” del correo")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirmar baja" })
  ).toHaveCount(0);
});

test("unsubscribe page confirms and links back to the store", async ({
  page,
}) => {
  await page.route("**/functions/v1/api/v1/unsubscribe", (route) =>
    route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { ok: true },
    })
  );
  await page.goto("/baja?token=00000000-0000-4000-8000-000000000000");
  await page.getByRole("button", { name: "Confirmar baja" }).click();
  await expect(page.getByText("Tus avisos se cancelaron.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirmar baja" })
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Volver a la tienda" })
  ).toBeVisible();
});
