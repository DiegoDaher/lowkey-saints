import { test, expect, type Page } from "@playwright/test";

async function login(page: Page, role = "admin") {
  await page.goto("/140210/login");
  await page.getByLabel("Correo", { exact: true }).fill(`${role}@example.test`);
  await page
    .getByLabel("Contraseña", { exact: true })
    .fill("test-only-password");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/140210$/);
}

type MockUser = {
  id: string;
  email: string;
  role: string;
  status: "PENDING" | "ACTIVE" | "DISABLED";
  invitedAt: string | null;
  confirmedAt: string | null;
  invitationExpired: boolean;
};

const status = (page: Page) =>
  page
    .getByRole("status")
    .filter({ hasNotText: /Cargando usuarios|Actualizando usuarios/ });

test("administrator invites users, sees pending status and manages each state", async ({
  page,
}) => {
  const now = new Date().toISOString();
  const users: MockUser[] = [
    {
      id: "expired",
      email: "expired@example.test",
      role: "OPERATOR",
      status: "PENDING",
      invitedAt: "2026-01-01T12:00:00Z",
      confirmedAt: null,
      invitationExpired: true,
    },
    {
      id: "active",
      email: "active@example.test",
      role: "OPERATOR",
      status: "ACTIVE",
      invitedAt: null,
      confirmedAt: now,
      invitationExpired: false,
    },
  ];
  const calls: string[] = [];
  await page.route("**/functions/v1/api/v1/admin/users**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const [, id, action] =
      url.pathname.match(/\/admin\/users\/([^/]+)(?:\/(.+))?$/) ?? [];
    calls.push(`${request.method()} ${action ?? (id ? "user" : "list")}`);
    if (request.method() === "GET") {
      const filter = url.searchParams.get("status") ?? "all";
      const count = (s: string) => users.filter((u) => u.status === s).length;
      return route.fulfill({
        json: {
          users: users.filter(
            (u) => filter === "all" || u.status === filter.toUpperCase()
          ),
          page: 1,
          hasMore: false,
          counts: {
            all: users.length,
            pending: count("PENDING"),
            active: count("ACTIVE"),
            disabled: count("DISABLED"),
          },
        },
      });
    }
    const user = users.find((u) => u.id === id);
    if (!id) {
      const input = request.postDataJSON();
      if (users.some((u) => u.email === input.email))
        return route.fulfill({
          status: 409,
          json: { error: "Ya existe una cuenta con ese correo." },
        });
      users.push({
        ...input,
        id: "new-" + users.length,
        status: "PENDING",
        invitedAt: now,
        confirmedAt: null,
        invitationExpired: false,
      });
      return route.fulfill({
        status: 201,
        json: { message: "Invitación enviada. La cuenta quedará pendiente." },
      });
    }
    if (request.method() === "DELETE") {
      users.splice(users.indexOf(user!), 1);
      return route.fulfill({ json: { message: "Invitación cancelada." } });
    }
    if (action === "invitation") {
      user!.invitationExpired = false;
      return route.fulfill({ json: { message: "Invitación reenviada." } });
    }
    if (action === "status") {
      user!.status = request.postDataJSON().status;
      return route.fulfill({
        json: {
          message:
            user!.status === "DISABLED"
              ? "Cuenta desactivada."
              : "Cuenta reactivada.",
        },
      });
    }
    if (action === "role") {
      user!.role = request.postDataJSON().role;
      return route.fulfill({ json: { message: "Rol actualizado." } });
    }
    return route.fulfill({
      json: { message: "Solicitud de correo aceptada." },
    });
  });
  await login(page);
  await page.getByRole("link", { name: "Usuarios", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Usuarios", exact: true })
  ).toBeVisible();

  // Invite: the new card is pending and explains it has no access yet.
  await page
    .getByRole("textbox", { name: "Correo", exact: true })
    .fill("operator-new@example.test");
  await page
    .getByRole("combobox", { name: "Rol", exact: true })
    .selectOption("OPERATOR");
  await page
    .getByRole("button", { name: "Invitar usuario", exact: true })
    .click();
  const invited = page.getByRole("article", {
    name: "operator-new@example.test",
  });
  await expect(invited).toContainText("Pendiente de confirmación");
  await expect(invited).toContainText("Sin acceso hasta que confirme");
  await expect(status(page)).toContainText("Invitación enviada");
  await page
    .getByRole("textbox", { name: "Correo", exact: true })
    .fill("operator-new@example.test");
  await page
    .getByRole("button", { name: "Invitar usuario", exact: true })
    .click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Ya existe"
  );

  // Filter chips with counts.
  const filters = page.getByRole("group", {
    name: "Filtrar usuarios por estado",
  });
  await expect(filters).toContainText("Pendientes · 2");
  await filters.getByRole("button", { name: /^Activos/ }).click();
  await expect(
    filters.getByRole("button", { name: /^Activos/ })
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("article")).toHaveCount(1);
  await filters.getByRole("button", { name: /^Desactivados/ }).click();
  await expect(page.getByText("No hay usuarios desactivados.")).toBeVisible();
  await filters.getByRole("button", { name: /^Todos/ }).click();

  // Expired invitation: visible state, resend and cancel with confirmation.
  const expired = page.getByRole("article", { name: "expired@example.test" });
  await expect(expired).toContainText("Invitación vencida");
  await expired
    .getByRole("button", { name: "Reenviar invitación", exact: true })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Reenviar invitación", exact: true })
    .click();
  await expect(status(page)).toContainText("Invitación reenviada");
  await expect(expired).toContainText("Pendiente de confirmación");
  await expired
    .getByRole("button", { name: "Cancelar invitación", exact: true })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Cancelar invitación", exact: true })
    .click();
  await expect(status(page)).toContainText("Invitación cancelada");
  await expect(expired).toHaveCount(0);

  // Pending accounts cannot be activated by hand or get a password link.
  await expect(invited.getByRole("button", { name: "Desactivar" })).toHaveCount(
    0
  );
  await expect(
    invited.getByRole("button", { name: "Enviar enlace de contraseña" })
  ).toHaveCount(0);

  // Active → disabled → active.
  const active = page.getByRole("article", { name: "active@example.test" });
  await active.getByRole("button", { name: "Desactivar", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Desactivar", exact: true })
    .click();
  await expect(active).toContainText("Desactivado");
  await active.getByRole("button", { name: "Reactivar", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Reactivar", exact: true })
    .click();
  await expect(active).toContainText("Activo");

  // Role is saved on its own.
  await active
    .getByRole("combobox", { name: "Rol de active@example.test" })
    .selectOption("ADMIN");
  await active.getByRole("button", { name: "Guardar rol" }).click();
  await expect(status(page)).toContainText("Rol actualizado");
  await active
    .getByRole("button", { name: "Enviar enlace de contraseña" })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Enviar enlace", exact: true })
    .click();
  await expect(status(page)).toContainText("Solicitud de correo aceptada");
  expect(calls).toEqual(
    expect.arrayContaining([
      "POST list",
      "POST invitation",
      "DELETE user",
      "PUT status",
      "PUT role",
      "POST password-link",
    ])
  );
});

test("invitation link activates the account before choosing a password", async ({
  page,
  request,
}) => {
  await page.goto(
    `/140210/auth/confirm?type=invite&token_hash=valid-invite-${Date.now()}`
  );
  await expect(page).toHaveURL(/\/140210\/restablecer\?invitacion=1$/);
  await expect(
    page.getByRole("heading", { name: "Crea tu contraseña" })
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText("cuenta del equipo");
  const accepted = await (
    await request.get("http://127.0.0.1:55440/test/invitations")
  ).json();
  expect(accepted.length).toBeGreaterThan(0);
  await page.goto("/140210/auth/confirm?type=invite&token_hash=expired");
  await expect(page).toHaveURL(/\/140210\/login\?enlace=invitacion$/);
  await expect(
    page.getByRole("alert").filter({ hasText: "invitación" })
  ).toContainText("reenvíe la invitación");
});

for (const role of ["admin", "operator"]) {
  test(`${role} changes own password from profile with current-password validation`, async ({
    page,
  }) => {
    await login(page, role);
    await page.getByRole("link", { name: "Mi perfil", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Mi perfil", exact: true })
    ).toBeVisible();
    await page
      .getByLabel("Contraseña actual", { exact: true })
      .fill("wrong-password");
    await page
      .getByLabel("Nueva contraseña", { exact: true })
      .fill("New-valid-password-123!");
    await page
      .getByLabel("Confirmar nueva contraseña", { exact: true })
      .fill("Different-password-123!");
    await page.getByRole("button", { name: "Guardar contraseña" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "deben coincidir"
    );
    // React resets uncontrolled inputs after the action completes.
    await page
      .getByLabel("Contraseña actual", { exact: true })
      .fill("wrong-password");
    await page
      .getByLabel("Nueva contraseña", { exact: true })
      .fill("New-valid-password-123!");
    await page
      .getByLabel("Confirmar nueva contraseña", { exact: true })
      .fill("New-valid-password-123!");
    await page.getByRole("button", { name: "Guardar contraseña" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "No se pudo cambiar"
    );
    await page
      .getByLabel("Contraseña actual", { exact: true })
      .fill("test-only-password");
    await page
      .getByLabel("Nueva contraseña", { exact: true })
      .fill("New-valid-password-123!");
    await page
      .getByLabel("Confirmar nueva contraseña", { exact: true })
      .fill("New-valid-password-123!");
    await page.getByRole("button", { name: "Guardar contraseña" }).click();
    await expect(page).toHaveURL(/\/140210\/login\?actualizada=1$/);
    await expect(
      page
        .getByRole("status")
        .filter({ hasNotText: /Cargando usuarios|Actualizando usuarios/ })
    ).toContainText("Contraseña actualizada");
  });
}

test("operator cannot open Users; anonymous profile requires login", async ({
  page,
}) => {
  const response = await page.goto("/140210/perfil");
  expect(response?.status()).toBe(401);
  await login(page, "operator");
  await expect(
    page.getByRole("link", { name: "Usuarios", exact: true })
  ).toHaveCount(0);
  await page.goto("/140210/usuarios");
  await expect(page).toHaveURL(/\/140210\/sin-acceso$/);
});
