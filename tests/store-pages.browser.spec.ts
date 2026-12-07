import { test, expect } from "@playwright/test";

test("home has no benefits strip or announcement bar", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "Cómo te entregamos" })
  ).toHaveCount(0);
  await expect(page.getByText("Envíos a todo México")).toHaveCount(0);
  // The skip link is still the first thing on the page.
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Saltar al contenido" })
  ).toBeFocused();
});

test("footer links to the policy pages and shows payment methods", async ({
  page,
}) => {
  await page.goto("/envios");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByText(/efectivo o transferencia/)).toBeVisible();

  await footer.getByRole("link", { name: "Cambios y devoluciones" }).click();
  await expect(page).toHaveURL(/\/cambios-y-devoluciones$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Cambios y devoluciones" })
  ).toBeVisible();

  await footer.getByRole("link", { name: "Aviso de privacidad" }).click();
  await expect(page).toHaveURL(/\/aviso-de-privacidad$/);
  await expect(
    page.getByRole("heading", { level: 2, name: "Tus derechos" })
  ).toBeVisible();
});

test("robots, sitemap and share image are served", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.ok()).toBe(true);
  const robotsText = await robots.text();
  expect(robotsText).toContain("Disallow: /admin");
  expect(robotsText).toMatch(/Sitemap: .*\/sitemap\.xml/);

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const xml = await sitemap.text();
  expect(xml).toContain("/catalogo</loc>");
  expect(xml).toContain("/aviso-de-privacidad</loc>");

  const image = await request.get("/opengraph-image");
  expect(image.ok()).toBe(true);
  expect(image.headers()["content-type"]).toContain("image/png");
});

test("header categories arrive in the first HTML, not after loading", async ({
  request,
}) => {
  const html = await (await request.get("/envios")).text();
  expect(html).toContain('href="/catalogo?categoria=tops"');
  expect(html).toContain('href="/catalogo?categoria=pantalones"');
});
