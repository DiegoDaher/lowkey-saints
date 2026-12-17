import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";

const fixture = "http://127.0.0.1:55440";
const draftRoute = "**/functions/v1/api/v1/admin/products/draft";
test.setTimeout(60000);

async function catalog(page: Page) {
  await page.goto("/140210/login");
  await page
    .getByLabel("Correo", { exact: true })
    .fill("inventory-admin@example.test");
  await page
    .getByLabel("Contraseña", { exact: true })
    .fill("test-only-password");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/140210$/);
  await page.goto("/140210/productos");
  await expect(
    page.getByRole("button", { name: "Nuevo producto", exact: true })
  ).toBeEnabled();
}
async function photo(name: string, background: string) {
  return {
    name,
    mimeType: "image/jpeg",
    buffer: await sharp({
      create: { width: 800, height: 1000, channels: 3, background },
    })
      .jpeg()
      .toBuffer(),
  };
}
/** Opens the assistant with two photos and notes, ready to generate. */
async function assistant(page: Page, notes: string) {
  await page.getByRole("button", { name: "Nuevo con IA", exact: true }).click();
  const modal = page.getByRole("dialog");
  await expect(
    modal.getByRole("button", { name: "Generar borrador" })
  ).toBeDisabled();
  await modal
    .locator('input[type="file"]')
    .setInputFiles([
      await photo("negro.jpg", "#111111"),
      await photo("azul.jpg", "#1b2a4a"),
    ]);
  await expect(modal.getByText("2 de 2 fotografías listas")).toBeVisible();
  await modal.getByLabel("Notas", { exact: true }).fill(notes);
  return modal;
}
const state = async (page: Page) =>
  (await page.request.get(fixture + "/test/inventory/state")).json();
const tab = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("tab", { name, exact: true });

test.beforeEach(async ({ request }) => {
  await request.post(fixture + "/test/inventory/reset");
});

test("photos and notes become a draft that a person completes and saves", async ({
  page,
}) => {
  await catalog(page);
  const before = (await state(page)).inventory.length;
  const modal = await assistant(page, "CH y M, negro y azul marino, 2 c/u");
  await modal.getByRole("button", { name: "Generar borrador" }).click();

  await expect(modal.getByLabel("Nombre", { exact: true })).toHaveValue(
    "Hoodie Borrador"
  );
  const pending = modal.getByRole("region", {
    name: "Pendientes del borrador",
  });
  await expect(pending).toContainText("Falta el precio de venta.");
  await expect(pending).toContainText("Falta la composición");
  await expect(modal.getByLabel("Precio de venta MXN")).toHaveValue("");
  const draft = await state(page);
  expect(draft.draftRequests[0].imagePaths).toHaveLength(2);
  expect(draft.draftRequests[0].notes).toContain("azul marino");
  expect(draft.inventory).toHaveLength(before); // Nothing is saved yet.

  // Saving without the missing price points to it.
  await modal.getByRole("button", { name: "Guardar y cerrar" }).click();
  await expect(modal).toBeVisible();
  expect((await state(page)).inventory).toHaveLength(before);
  await modal.getByLabel("Precio de venta MXN").fill("1999");

  await tab(page, "Tallas y colores").click();
  await expect(modal.getByLabel("SKU de Negro, talla CH")).toHaveValue(
    "LKS-HOO-BOR-NEG-CH"
  );
  await modal.getByLabel("Existencias de Negro, talla M").fill("5");
  // The photo follows its color when the person renames it.
  await modal.getByLabel("Nombre del color 2").fill("Azul noche");
  await modal.getByRole("button", { name: "Guardar y cerrar" }).click();
  await expect(modal).toBeHidden();

  const { inventory } = await state(page);
  const saved = inventory.at(-1);
  expect(saved.name).toBe("Hoodie Borrador");
  expect(saved.salePrice).toBe("1999");
  expect(
    saved.variants.map((v: { color: string; size: string; stock: number }) => [
      v.color,
      v.size,
      v.stock,
    ])
  ).toEqual([
    ["Negro", "CH", 2],
    ["Negro", "M", 5],
    ["Azul noche", "CH", 2],
    ["Azul noche", "M", 2],
  ]);
  expect(saved.images.map((im: { color: string }) => im.color)).toEqual([
    "Negro",
    "Azul noche",
  ]);
});

test("a failed draft keeps photos and notes, and can be cancelled", async ({
  page,
}) => {
  await catalog(page);
  await page.route(draftRoute, (route) =>
    route.fulfill({
      status: 429,
      json: { error: "Se agotó el límite gratuito de la IA." },
    })
  );
  const modal = await assistant(page, "Notas que no se pierden");
  await modal.getByRole("button", { name: "Generar borrador" }).click();
  await expect(modal.getByRole("alert")).toContainText("límite gratuito");
  await expect(modal.getByLabel("Notas", { exact: true })).toHaveValue(
    "Notas que no se pierden"
  );
  await expect(modal.getByText("2 de 2 fotografías listas")).toBeVisible();

  await page.unroute(draftRoute);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(draftRoute, async (route) => {
    await gate;
    await route.abort().catch(() => {});
  });
  await modal.getByRole("button", { name: "Generar borrador" }).click();
  await modal.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(
    modal.getByRole("button", { name: "Generar borrador" })
  ).toBeEnabled();
  await expect(modal.getByRole("alert")).toHaveCount(0);
  release();

  await page.unroute(draftRoute);
  await modal.getByRole("button", { name: "Generar borrador" }).click();
  await expect(modal.getByLabel("Nombre", { exact: true })).toHaveValue(
    "Hoodie Borrador"
  );
  // An unsaved draft is not lost by accident.
  await page.getByRole("button", { name: "Cerrar editor" }).click();
  await expect(
    page.getByRole("heading", { name: "Hay cambios sin guardar" })
  ).toBeVisible();
});

test("a product captured by hand can include sizes and stock", async ({
  page,
}) => {
  await catalog(page);
  await page
    .getByRole("button", { name: "Nuevo producto", exact: true })
    .click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Nombre", { exact: true }).fill("Playera lisa");
  await modal.getByLabel("Dirección del producto").fill("playera-lisa");
  await modal.getByLabel("Precio de venta MXN").fill("350");
  await modal.getByRole("checkbox", { name: "Camisetas", exact: true }).check();
  await tab(page, "Tallas y colores").click();
  await modal.getByRole("button", { name: "Agregar color" }).click();
  await modal.getByLabel("Nombre del color 1").fill("Blanco");
  await modal.getByLabel("Talla 1 de Blanco").fill("CH");
  await modal.getByRole("button", { name: "Agregar talla a Blanco" }).click();
  await modal.getByLabel("Talla 2 de Blanco").fill("CH");
  await modal.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(modal.getByText(/Talla y color repetidos/)).toBeVisible();
  await modal.getByLabel("Talla 2 de Blanco").fill("M");
  await modal.getByLabel("Existencias de Blanco, talla M").fill("4");
  await modal.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(modal.getByText(/^Prenda guardada/)).toBeVisible();
  // Once it exists, variants are edited in their own section.
  await expect(tab(page, "Tallas y colores")).toHaveCount(0);
  const saved = (await state(page)).inventory.at(-1);
  expect(
    saved.variants.map((v: { sku: string; stock: number }) => [v.sku, v.stock])
  ).toEqual([
    ["LKS-PLA-LIS-BLA-CH", 0],
    ["LKS-PLA-LIS-BLA-M", 4],
  ]);
});

test("the assistant and its draft fit on a 390 px phone", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await catalog(page);
  const modal = await assistant(page, "CH y M, negro y azul marino");
  await page.screenshot({ path: info.outputPath("asistente-390.png") });
  await modal.getByRole("button", { name: "Generar borrador" }).click();
  await expect(modal.getByLabel("Nombre", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("borrador-390.png") });
  await tab(page, "Tallas y colores").click();
  await expect(
    modal.getByLabel("Existencias de Negro, talla CH")
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("variantes-390.png") });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390);
  await modal.getByLabel("SKU de Azul marino, talla M").fill("otro sku");
  await expect(modal.getByLabel("SKU de Azul marino, talla M")).toHaveValue(
    "OTRO-SKU"
  );
  // Offenders are listed, so a failure says what overflows.
  expect(
    await modal.locator(".admin-new-color").evaluateAll((els) =>
      els.flatMap((el) => {
        const limit = el.getBoundingClientRect().right;
        return [...el.querySelectorAll("*")]
          .filter((n) => n.getBoundingClientRect().right > limit)
          .map((n) => n.outerHTML.slice(0, 120));
      })
    )
  ).toEqual([]);
});
