import { test, expect, type Page } from "@playwright/test";

test.setTimeout(60000);
const conversationId = "30000000-0000-4000-8000-000000000001";
const channelId = "30000000-0000-4000-8000-000000000002";
const now = () => new Date().toISOString();

async function login(page: Page, email: string) {
  await page.goto("/140210/login");
  await page.getByLabel("Correo", { exact: true }).fill(email);
  await page
    .getByLabel("Contraseña", { exact: true })
    .fill("test-only-password");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/140210$/);
}

function summary(state: string, version: number) {
  return {
    id: conversationId,
    waId: "5216181234567",
    profileName: "Ana López",
    channelLabel: "Principal",
    state,
    handoffReason: state === "HANDOFF" ? "Posible reclamo" : null,
    handoffAt: state === "HANDOFF" ? now() : null,
    lastActivityAt: now(),
    windowOpen: true,
    optedOut: false,
    lastMessage: "Mi pedido no llegó",
    version,
  };
}

/** In-memory API for the WhatsApp section, served to the browser. */
async function mockApi(page: Page, role: "ADMIN" | "OPERATOR") {
  let state = "HANDOFF";
  let version = 1;
  const messages = [
    {
      id: "m1",
      direction: "IN",
      kind: "text",
      text: "Mi pedido no llegó",
      status: "PROCESSED",
      error: null,
      sentAt: now(),
      fromOperator: false,
    },
  ];
  const channels: Record<string, unknown>[] = [];
  const writes: { path: string; body: unknown }[] = [];
  await page.route("**/functions/v1/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v1/, "");
    const body = request.postData() ? JSON.parse(request.postData()!) : null;
    if (request.method() !== "GET") writes.push({ path, body });
    const reply = (value: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(value),
      });
    if (path === "/admin/me") return reply({ id: "u", role, status: "ACTIVE" });
    if (path === "/admin/whatsapp/conversations")
      return reply({
        items:
          url.searchParams.get("filter") === "handoff" && state !== "HANDOFF"
            ? []
            : [summary(state, version)],
        total: 1,
        page: 1,
        pages: 1,
        handoffs: state === "HANDOFF" ? 1 : 0,
      });
    if (path === `/admin/whatsapp/conversations/${conversationId}`)
      return reply({ ...summary(state, version), orderId: null, messages });
    if (path.startsWith(`/admin/whatsapp/conversations/${conversationId}/`)) {
      if (body.version !== version)
        return reply(
          { error: "La conversación cambió; recarga para ver lo nuevo" },
          409
        );
      version++;
      if (path.endsWith("/reply")) {
        state = "HANDOFF";
        messages.push({
          id: "m" + version,
          direction: "OUT",
          kind: "text",
          text: body.text,
          status: "SENT",
          error: null,
          sentAt: now(),
          fromOperator: true,
        });
      } else if (path.endsWith("/release")) state = "IDLE";
      return reply({ ...summary(state, version), orderId: null, messages });
    }
    if (path === "/admin/whatsapp/channels") {
      if (role !== "ADMIN") return reply({ error: "No tienes permiso" }, 403);
      if (request.method() === "POST") {
        const created = {
          ...body,
          id: channelId,
          verifiedName: null,
          wabaId: body.wabaId,
          tokenConfigured: true,
          version: 0,
          createdAt: now(),
          updatedAt: now(),
        };
        channels.push(created);
        return reply(created, 201);
      }
      return reply(channels);
    }
    if (path === `/admin/whatsapp/channels/${channelId}/test`) {
      Object.assign(channels[0], { verifiedName: "Lowkey Saints", version: 1 });
      return reply({ ok: true, qualityRating: "GREEN", channel: channels[0] });
    }
    return reply({ error: "Ruta no simulada" }, 404);
  });
  return { writes };
}

test("the team answers a handed-off chat and gives it back to the assistant", async ({
  page,
}) => {
  const api = await mockApi(page, "OPERATOR");
  await login(page, "operator@example.test");
  await page.getByRole("link", { name: "WhatsApp", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "WhatsApp", exact: true })
  ).toBeVisible();
  // Operators see the inbox but not the numbers.
  await expect(page.getByRole("tab", { name: "Números" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Requieren atención · 1" })
  ).toBeVisible();
  await page.getByRole("button", { name: /Ana López/ }).click();
  await expect(page.getByText("Mi pedido no llegó").last()).toBeVisible();
  await page.getByLabel("Responder").fill("Hola Ana, ya lo revisamos.");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByText("Mensaje enviado.")).toBeVisible();
  await expect(page.getByText(/Equipo ·/)).toBeVisible();
  await page.getByRole("button", { name: "Devolver al asistente" }).click();
  await expect(
    page.getByText("El asistente vuelve a atender este chat.")
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Tomar conversación" })
  ).toBeVisible();
  expect(api.writes.map((w) => w.path)).toEqual([
    `/admin/whatsapp/conversations/${conversationId}/reply`,
    `/admin/whatsapp/conversations/${conversationId}/release`,
  ]);
  expect(api.writes[0].body).toEqual({
    text: "Hola Ana, ya lo revisamos.",
    version: 1,
  });
});

test("an ADMIN adds a number in test mode and checks the connection", async ({
  page,
}) => {
  const api = await mockApi(page, "ADMIN");
  await login(page, "admin@example.test");
  await page.goto("/140210/whatsapp");
  await page.getByRole("tab", { name: "Números" }).click();
  await expect(page.getByText("Sin números configurados")).toBeVisible();
  await page.getByRole("button", { name: "Agregar número" }).click();
  await page.getByLabel("Nombre interno").fill("Principal");
  await page
    .getByLabel("Número visible (con lada de país)")
    .fill("+52 618 123 4567");
  await page.getByLabel("Phone number ID (Meta)").fill("1234567890");
  await expect(page.getByLabel("Modo")).toHaveValue("SHADOW");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Número guardado.")).toBeVisible();
  await expect(page.getByText("Prueba (no envía)")).toBeVisible();
  await expect(
    page.getByText("Número de la tienda", { exact: true })
  ).toBeVisible();
  const created = api.writes.find((w) => w.path === "/admin/whatsapp/channels")!
    .body as Record<string, unknown>;
  expect(created).toMatchObject({
    phoneNumberId: "1234567890",
    mode: "SHADOW",
    isDefault: true,
    accessTokenSecret: "WHATSAPP_ACCESS_TOKEN",
  });
  await page.getByRole("button", { name: "Probar conexión" }).click();
  await expect(
    page.getByText(/Conexión correcta: .*Lowkey Saints.*GREEN/)
  ).toBeVisible();
});

test("the WhatsApp section is not public", async ({ page }) => {
  expect((await page.goto("/140210/whatsapp"))?.status()).toBe(401);
});
