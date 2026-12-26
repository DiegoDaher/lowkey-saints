import { test, expect } from "@playwright/test";
for (const retry of [false, true]) {
  test(`catalog, cart persistence and order receipt (retry: ${retry})`, async ({
    page,
  }) => {
    let firstKey: string | undefined;
    let orderAttempts = 0;
    const productId = "10000000-0000-4000-8000-000000000001",
      variantId = "10000000-0000-4000-8000-000000000002";
    await page.route("**/functions/v1/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      let value: unknown = [];
      if (url.pathname.endsWith("/categories"))
        value = [{ id: "tops", name: "Tops", slug: "tops" }];
      if (url.pathname.endsWith("/products"))
        value = {
          items: [
            {
              id: productId,
              name: "Camiseta de prueba",
              slug: "camiseta-prueba",
              description: "Algodón",
              salePrice: "100.25",
              isArchived: false,
              version: 0,
              modelHeightCm: null,
              modelSize: null,
              images: [],
              categories: [
                { category: { id: "tops", name: "Tops", slug: "tops" } },
              ],
              measurements: [],
              variants: [
                {
                  id: variantId,
                  size: "M",
                  color: "Negro",
                  colorHex: "#111111",
                  sku: "TEST",
                  stock: 2,
                  version: 0,
                },
              ],
            },
          ],
          total: 1,
          page: 1,
          pages: 1,
        };
      if (url.pathname.endsWith("/orders")) {
        const body = route.request().postDataJSON();
        expect(body.items).toEqual([{ variantId, quantity: 1 }]);
        expect(body).not.toHaveProperty("totalAmount");
        orderAttempts++;
        if (retry && orderAttempts === 1) {
          firstKey = body.idempotencyKey;
          await route.fulfill({
            status: 503,
            json: { error: "Intenta de nuevo" },
            headers: { "Access-Control-Allow-Origin": "*" },
          });
          return;
        }
        if (retry) expect(body.idempotencyKey).toBe(firstKey);
        value = {
          id: productId,
          orderNumber: 42,
          status: "PENDING_PAYMENT",
          totalAmount: "100.25",
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          whatsappUrl: "https://wa.me/525555555555?text=Pedido%2042",
        };
      }
      await route.fulfill({
        json: value,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    });
    await page.goto("/catalogo");
    await expect(
      page.getByRole("heading", { name: "Camiseta de prueba" })
    ).toBeVisible();
    await page.evaluate(
      ({ variantId }) =>
        localStorage.setItem(
          "lowkey-cart",
          JSON.stringify([
            {
              variantId,
              name: "Camiseta de prueba",
              size: "M",
              color: "Negro",
              price: "100.25",
              quantity: 1,
            },
          ])
        ),
      { variantId }
    );
    // Start a new document after seeding the persisted cart, as a returning customer.
    await page.reload();
    // The legacy `lowkey-cart` seed is migrated to `cart-storage` on load.
    await page.getByRole("button", { name: "Bolsa, 1 artículo" }).click();
    const drawer = page.getByRole("dialog", { name: /Tu bolsa/ });
    await expect(drawer.getByText("Camiseta de prueba")).toBeVisible();
    await expect(drawer.getByTestId("side-cart-subtotal")).toHaveText(
      /100\.25/
    );
    await drawer.getByRole("link", { name: "Finalizar pedido" }).click();
    await expect(page).toHaveURL(/\/bolsa$/);
    const bagList = page.getByRole("list", { name: "Artículos en tu bolsa" });
    await expect(drawer).toBeHidden();
    await expect(bagList.getByText("Camiseta de prueba")).toBeVisible();
    await page.reload();
    await expect(bagList.getByText("Camiseta de prueba")).toBeVisible();
    await page.getByLabel("Nombre", { exact: true }).fill("Cliente de prueba");
    await page
      .getByLabel("Teléfono (WhatsApp)", { exact: true })
      .fill("5555555555");
    // Online payment is the default; this flow checks the WhatsApp receipt.
    await page.getByRole("radio", { name: /Acordar por WhatsApp/ }).check();
    await page
      .getByRole("button", { name: "Crear pedido", exact: true })
      .click();
    if (retry) {
      await expect(page.getByRole("main").getByRole("alert")).toHaveText(
        "No pudimos crear tu pedido. Inténtalo de nuevo en unos minutos."
      );
      expect(
        await page.evaluate(
          () => JSON.parse(localStorage.getItem("cart-storage") || "{}").items
        )
      ).toHaveLength(1);
      expect(
        await page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("lowkey-pending-order") || "null")
              .key
        )
      ).toBe(firstKey);
      await page
        .getByRole("button", { name: "Crear pedido", exact: true })
        .click();
    }
    await expect(
      page.getByRole("heading", { name: /Pedido #42/ })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Continuar en WhatsApp" })
    ).toHaveAttribute("href", "https://wa.me/525555555555?text=Pedido%2042");
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem("cart-storage") || "{}").items
      )
    ).toEqual([]);
    expect(
      await page.evaluate(() => localStorage.getItem("lowkey-pending-order"))
    ).toBeNull();
    expect(orderAttempts).toBe(retry ? 2 : 1);
    // The receipt survives a reload until the hold expires.
    await page.reload();
    await expect(
      page.getByRole("heading", { name: /Pedido #42/ })
    ).toBeVisible();
    await page.screenshot({
      path: `test-results/checkout-${retry}.png`,
      fullPage: true,
    });
  });
}
test("admin routes reject anonymous visitors", async ({ page }) => {
  expect((await page.goto("/140210"))?.status()).toBe(401);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Error 401"
  );
});
