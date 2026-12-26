import {
  CalculateFinancialMarginsUseCase,
  calculateFinancialRow,
} from "../_shared/inventory/application/CalculateFinancialMarginsUseCase.ts";
import {
  financialPricesInput,
  financialSettingsInput,
  financialQuery,
} from "../_shared/financial-contracts.ts";
import { productStorage } from "../_shared/storage/adapter.ts";
import { uploadMedia, discardMedia } from "../_shared/storage/media.ts";
import { availableOrderActions } from "../_shared/orders/domain/OrderStateValidator.ts";
import { WhatsAppMessageSerializer } from "../_shared/orders/infra/WhatsAppMessageSerializer.ts";
import {
  ProviderError,
  stripeGatewayFromEnv,
  type StripeGateway,
} from "../_shared/payments/infra/StripeGateway.ts";
import { DraftProductUseCase } from "../_shared/product-assistant/application/DraftProductUseCase.ts";
import { productModelFromEnv } from "../_shared/product-assistant/infra/GeminiProductModel.ts";
import type { ProductModel } from "../_shared/product-assistant/infra/ProductModel.ts";
import { verifyStripeSignature } from "../_shared/payments/infra/verifyStripeSignature.ts";
import { StartStripeCheckoutUseCase } from "../_shared/payments/application/StartStripeCheckoutUseCase.ts";
import { HandleStripeEventUseCase } from "../_shared/payments/application/HandleStripeEventUseCase.ts";
import type { StripeEvent } from "../_shared/payments/domain/StripeEventPolicy.ts";
import { createClient } from "@supabase/supabase-js";
import {
  createWhatsAppBot,
  publicWhatsAppPhone,
} from "../_shared/whatsapp/bot.ts";
import type { GatewayFactory } from "../_shared/whatsapp/infra/MessagingGateway.ts";
import {
  channelInput,
  channelUpdateInput,
  conversationsQuery,
  conversationVersionInput,
  operatorReplyInput,
} from "../_shared/whatsapp/contracts.ts";
import { AuthGateway } from "../_shared/admin-users/infra/AuthGateway.ts";
import { ListAdminUsersUseCase } from "../_shared/admin-users/application/ListAdminUsersUseCase.ts";
import { InviteAdminUserUseCase } from "../_shared/admin-users/application/InviteAdminUserUseCase.ts";
import { CancelInvitationUseCase } from "../_shared/admin-users/application/CancelInvitationUseCase.ts";
import { AcceptInvitationUseCase } from "../_shared/admin-users/application/AcceptInvitationUseCase.ts";
import { ChangeAdminUserUseCase } from "../_shared/admin-users/application/ChangeAdminUserUseCase.ts";
import { SendPasswordLinkUseCase } from "../_shared/admin-users/application/SendPasswordLinkUseCase.ts";
import {
  adminPermission,
  hasPermission,
  type AdminPermission,
} from "../_shared/admin-access.ts";
import { z } from "zod";
import { db } from "../_shared/db.ts";
import { ShopService, productInclude } from "../_shared/service.ts";
import { AppError, hash } from "../_shared/domain.ts";
import {
  orderInput,
  productCreateInput,
  productDraftInput,
  productInput,
  stockInput,
  subscriptionInput,
  statusInput,
  orderStatusInput,
  variantInput,
  variantUpdateInput,
  archiveInput,
  money,
  id,
  catalogQuery,
  notificationStatuses,
  restockAdminQuery,
  retryInput,
  inviteUserInput,
  changeRoleInput,
  changeStatusInput,
  usersQuery,
} from "../_shared/contracts.ts";
import { retryEligibility } from "../_shared/restock/domain/NotificationDeliveryPolicy.ts";
import {
  GetCatalogFilteredUseCase,
  catalogFacetCategoriesWhere,
  catalogFacets,
  catalogFacetsWhere,
} from "../_shared/catalog/application/GetCatalogFilteredUseCase.ts";
import { PrismaCatalogRepository } from "../_shared/catalog/infra/PrismaCatalogRepository.ts";
import { Prisma } from "../_shared/generated/prisma/client.ts";
import {
  readJsonBody,
  readLimitedBody,
  IMAGE_BODY_LIMIT,
} from "../_shared/request-body.ts";
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const auth = createClient(
  supabaseUrl,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } }
);
/** Collects per-request phase durations for the Server-Timing header. */
class Timing {
  private entries: string[] = [];
  private start = performance.now();
  async measure<T>(name: string, run: () => Promise<T>): Promise<T> {
    const t = performance.now();
    try {
      return await run();
    } finally {
      this.entries.push(`${name};dur=${(performance.now() - t).toFixed(1)}`);
    }
  }
  measureSync<T>(name: string, run: () => T): T {
    const t = performance.now();
    try {
      return run();
    } finally {
      this.entries.push(`${name};dur=${(performance.now() - t).toFixed(1)}`);
    }
  }
  header() {
    return [
      ...this.entries,
      `total;dur=${(performance.now() - this.start).toFixed(1)}`,
    ].join(", ");
  }
}
const origins = (Deno.env.get("ALLOWED_ORIGINS") || "http://localhost:3000")
  .split(",")
  .map((s) => s.trim());
function decorate<T>(value: T): T {
  const storage = productStorage(auth);
  return JSON.parse(JSON.stringify(value), (key, val) => {
    if (key === "images" && Array.isArray(val))
      return val.map((im) => ({
        ...im,
        url: storage.publicUrl(im.path),
      }));
    return val;
  });
}
export function createApiHandler(
  database: ShopService["db"] = db,
  authClient: typeof auth = auth,
  stripe: StripeGateway | null = stripeGatewayFromEnv(),
  productModel: ProductModel | null = productModelFromEnv(),
  whatsappGateways?: GatewayFactory
) {
  const db = database;
  const auth = authClient;
  const shop = new ShopService(db, stripe);
  const whatsapp = createWhatsAppBot({
    db,
    shop,
    stripe,
    gateways: whatsappGateways,
  });
  /** A Stripe order is never confirmed by hand: only its payment does it. */
  const orderActions = (
    order: {
      status: Parameters<typeof availableOrderActions>[0];
      expiresAt: Date;
      paymentMethod: string;
    },
    now: Date
  ) =>
    availableOrderActions(order.status, order.expiresAt, now).filter(
      (a) => a !== "CONFIRMED" || order.paymentMethod !== "STRIPE"
    );
  const catalog = new GetCatalogFilteredUseCase(
    new PrismaCatalogRepository(db)
  );
  const finances = new CalculateFinancialMarginsUseCase(shop);
  async function administrator(
    req: Request,
    permission: AdminPermission | null,
    timing: Timing
  ) {
    const bearer = req.headers
      .get("authorization")
      ?.match(/^Bearer (.+)$/)?.[1];
    if (!bearer) throw new AppError(401, "Inicia sesión");
    // getClaims verifies the JWT locally against the cached JWKS when the
    // project signs with asymmetric keys; with a legacy secret it falls back
    // to the same Auth request getUser makes. The profile lookup below keeps
    // deactivation immediate either way.
    const { data, error } = await timing.measure("auth", () =>
      auth.auth.getClaims(bearer)
    );
    const userId = data?.claims?.sub;
    if (error || !userId) throw new AppError(401, "Sesión no válida");
    const profile = await timing.measure("profile", () =>
      db.adminProfile.findUnique({ where: { id: userId } })
    );
    // An invitee confirming the email is the only non-ACTIVE caller allowed,
    // and only on that route; the use case checks Auth's confirmation.
    if (permission === "invitation") {
      if (profile && profile.status !== "DISABLED") return profile;
      throw new AppError(403, "No tienes permiso");
    }
    if (
      profile?.status !== "ACTIVE" ||
      !permission ||
      !hasPermission(profile.role, permission)
    )
      throw new AppError(403, "No tienes permiso");
    return profile;
  }
  async function body(req: Request) {
    return readJsonBody(req);
  }
  return async (req: Request) => {
    const origin = req.headers.get("origin");
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    if (origin && origins.includes(origin)) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Timing-Allow-Origin"] = origin;
      headers["Access-Control-Allow-Headers"] =
        "authorization, apikey, content-type, x-client-info";
      headers["Access-Control-Allow-Methods"] =
        "GET,POST,PUT,PATCH,DELETE,OPTIONS";
    }
    const timing = new Timing();
    const json = (data: unknown, status = 200) => {
      const payload = timing.measureSync("serialize", () =>
        JSON.stringify(decorate(data))
      );
      return new Response(payload, {
        status,
        headers: { ...headers, "Server-Timing": timing.header() },
      });
    };
    try {
      if (origin && !origins.includes(origin))
        throw new AppError(403, "Origen no autorizado");
      if (req.method === "OPTIONS")
        return new Response(null, { status: 204, headers });
      const url = new URL(req.url);
      const route = url.pathname
        .replace(/^.*?\/api(?=\/|$)/, "")
        .replace(/\/$/, "");
      const method = req.method;
      const adminRoute = route.startsWith("/v1/admin");
      const profile = adminRoute
        ? await administrator(req, adminPermission(route, method), timing)
        : null;
      // RFC 8058 one-click unsubscribe: mail providers POST from shared IPs, so
      // only the global budget applies. The token is an unguessable UUID.
      const oneClick = route === "/v1/unsubscribe/one-click";
      // Stripe also sends from shared IPs; the signature authenticates it.
      const stripeWebhook = route === "/v1/webhooks/stripe";
      if (oneClick && (method === "GET" || method === "HEAD")) {
        const token = url.searchParams.get("token") ?? "";
        const site = (Deno.env.get("SITE_URL") || origins[0]).replace(
          /\/$/,
          ""
        );
        return new Response(null, {
          status: 303,
          headers: {
            ...headers,
            Location:
              site +
              "/baja" +
              (token ? "?token=" + encodeURIComponent(token) : ""),
          },
        });
      }
      if (method !== "GET") {
        const ip =
          req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
          "unknown";
        const secret = Deno.env.get("RATE_LIMIT_SECRET");
        if (!secret)
          throw new AppError(503, "Servicio pendiente de configuración");
        // Global budget also bounds requests with spoofed proxy headers.
        await shop.rateLimit("global-write", 1000);
        if (!oneClick && !stripeWebhook)
          await shop.rateLimit(
            await hash(secret + ":" + (profile?.id || ip)),
            profile ? 120 : 20
          );
      }
      if (route === "/v1/store/contact" && method === "GET")
        return json({ whatsappPhone: await publicWhatsAppPhone(db) });
      if (route === "/v1/categories" && method === "GET")
        return json(await db.category.findMany({ orderBy: { name: "asc" } }));
      if (route === "/v1/catalog/facets" && method === "GET")
        return json(
          catalogFacets(
            await db.productVariant.findMany({
              where: catalogFacetsWhere,
              select: { size: true, color: true, colorHex: true },
              distinct: ["size", "color"],
              orderBy: [{ color: "asc" }, { size: "asc" }],
            }),
            await db.category.findMany({
              where: catalogFacetCategoriesWhere,
              select: { name: true, slug: true },
              orderBy: { name: "asc" },
            })
          )
        );
      if (route === "/v1/products" && method === "GET") {
        const filters = catalogQuery.parse({
          page: url.searchParams.get("page") ?? undefined,
          category: url.searchParams.get("category") ?? undefined,
          q: url.searchParams.get("q") ?? undefined,
          min: url.searchParams.get("min") ?? undefined,
          max: url.searchParams.get("max") ?? undefined,
          size: url.searchParams.getAll("size"),
          color: url.searchParams.getAll("color"),
          sort: url.searchParams.get("sort") ?? undefined,
        });
        return json(await catalog.execute(filters));
      }
      if (route === "/v1/admin/products" && method === "GET") {
        const page = z.coerce
          .number()
          .int()
          .min(1)
          .max(10000)
          .parse(url.searchParams.get("page") || 1);
        const take = 24;
        const category = url.searchParams.get("category");
        const q = url.searchParams.get("q");
        const sort = url.searchParams.get("sort");
        const min = url.searchParams.get("min");
        const max = url.searchParams.get("max");
        const sizes = url.searchParams.getAll("size");
        const colors = url.searchParams.getAll("color");
        const state = profile
          ? z
              .enum(["active", "archived", "all"])
              .parse(url.searchParams.get("state") || "all")
          : "active";
        const where: Prisma.ProductWhereInput = {
          ...(state === "all" ? {} : { isArchived: state === "archived" }),
          ...(category
            ? {
                categories: {
                  some: {
                    category: { OR: [{ slug: category }, { name: category }] },
                  },
                },
              }
            : {}),
          ...(q
            ? { name: { contains: q.slice(0, 100), mode: "insensitive" } }
            : {}),
          ...(min || max
            ? {
                salePrice: {
                  ...(min ? { gte: money.parse(min) } : {}),
                  ...(max ? { lte: money.parse(max) } : {}),
                },
              }
            : {}),
          ...(sizes.length || colors.length
            ? {
                variants: {
                  some: {
                    isArchived: false,
                    ...(sizes.length ? { size: { in: sizes } } : {}),
                    ...(colors.length ? { color: { in: colors } } : {}),
                  },
                },
              }
            : {}),
        };
        const orderBy: Prisma.ProductOrderByWithRelationInput[] =
          sort === "precio-asc"
            ? [{ salePrice: "asc" }, { id: "asc" }]
            : sort === "precio-desc"
              ? [{ salePrice: "desc" }, { id: "asc" }]
              : [{ createdAt: "desc" }, { id: "asc" }];
        // Two independent reads: no transaction needed, so they run in parallel.
        const [items, total] = await timing.measure("query", () =>
          Promise.all([
            db.product.findMany({
              where,
              include: {
                ...productInclude,
                variants: profile
                  ? productInclude.variants
                  : {
                      ...productInclude.variants,
                      where: { isArchived: false },
                    },
              },
              orderBy,
              skip: (page - 1) * take,
              take,
            }),
            db.product.count({ where }),
          ])
        );
        return json({ items, total, page, pages: Math.ceil(total / take) });
      }
      if (route.startsWith("/v1/products/") && method === "GET") {
        const p = await db.product.findFirst({
          where: {
            slug: decodeURIComponent(route.slice(13)),
            isArchived: false,
          },
          include: {
            ...productInclude,
            variants: { where: { isArchived: false } },
            complements: {
              where: { complementary: { isArchived: false } },
              orderBy: { position: "asc" },
              include: {
                complementary: {
                  include: {
                    ...productInclude,
                    variants: { where: { isArchived: false } },
                  },
                },
              },
            },
          },
        });
        if (!p) throw new AppError(404, "Producto no encontrado");
        return json(p);
      }
      if (route === "/v1/orders" && method === "POST") {
        const input = orderInput.parse(await body(req));
        // The default WhatsApp channel, or WHATSAPP_PHONE while there is none.
        const phone = await publicWhatsAppPhone(db);
        if (!phone) throw new AppError(503, "Pedidos aún no disponibles");
        const siteUrl = Deno.env.get("SITE_URL");
        if (input.paymentMethod === "STRIPE" && (!stripe || !siteUrl))
          throw new AppError(503, "El pago en línea aún no está disponible");
        await shop.rateLimit("phone:" + (await hash(input.clientPhone)), 5);
        const o = await shop.createOrder(input);
        const checkoutUrl =
          o.paymentMethod === "STRIPE"
            ? await new StartStripeCheckoutUseCase(
                db,
                stripe!,
                siteUrl!
              ).execute(o)
            : undefined;
        return json(
          {
            id: o.id,
            orderNumber: o.orderNumber,
            status: o.status,
            totalAmount: o.totalAmount,
            expiresAt: o.expiresAt,
            whatsappUrl: new WhatsAppMessageSerializer().serialize(phone, o),
            paymentMethod: o.paymentMethod,
            checkoutUrl,
          },
          201
        );
      }
      const publicOrderMatch = route.match(/^\/v1\/orders\/([^/]+)$/);
      if (publicOrderMatch && method === "GET") {
        // The id is an unguessable UUID; no personal data is returned.
        const o = await db.order.findUnique({
          where: { id: id.parse(publicOrderMatch[1]) },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            paymentMethod: true,
            paymentStatus: true,
            totalAmount: true,
            expiresAt: true,
            paymentInstructionsUrl: true,
          },
        });
        if (!o) throw new AppError(404, "Pedido no encontrado");
        return json(o);
      }
      if (stripeWebhook && method === "POST") {
        const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
        if (!secret) throw new AppError(503, "Webhook no configurado");
        const raw = new TextDecoder().decode(
          await readLimitedBody(req, 512 * 1024)
        );
        if (
          !(await verifyStripeSignature(
            raw,
            req.headers.get("stripe-signature"),
            secret
          ))
        )
          throw new AppError(400, "Firma no válida");
        let event: StripeEvent;
        try {
          event = JSON.parse(raw);
        } catch {
          throw new AppError(400, "JSON inválido");
        }
        if (typeof event?.id !== "string" || typeof event?.type !== "string")
          throw new AppError(400, "Evento no válido");
        const result = await new HandleStripeEventUseCase(
          shop,
          stripe,
          whatsapp.notifier
        ).execute(event);
        console.log(
          JSON.stringify({ event: "stripe.webhook", type: event.type, result })
        );
        return json({ received: true, result });
      }
      if (route === "/v1/restock" && method === "POST") {
        const v = subscriptionInput.parse(await body(req));
        await shop.rateLimit("email:" + (await hash(v.email)), 5);
        const result = await shop.subscribe(v.email, v.variantId, v.reactivate);
        return json({ result }, result === "created" ? 201 : 200);
      }
      if (oneClick && method === "POST") {
        // Body is "List-Unsubscribe=One-Click" (form encoded); the token is in the URL.
        await req.body?.cancel().catch(() => {});
        const token = id.safeParse(url.searchParams.get("token"));
        if (!token.success) throw new AppError(400, "Enlace no válido");
        await shop.unsubscribe(token.data);
        return json({ ok: true });
      }
      if (route === "/v1/unsubscribe" && method === "POST") {
        const v = z.object({ token: id }).parse(await body(req));
        await shop.unsubscribe(v.token);
        return json({ ok: true });
      }
      if (route === "/v1/admin/me" && method === "GET") return json(profile);
      if (route === "/v1/admin/health" && method === "GET") {
        const result = await db.$transaction(
          (tx) =>
            tx.$queryRaw<
              {
                ok: number;
                ssl: boolean;
                version: string | null;
                cipher: string | null;
              }[]
            >`SELECT 1 AS ok, ssl, version, cipher FROM pg_stat_ssl WHERE pid=pg_backend_pid()`
        );
        return json({
          database: result[0]?.ok === 1,
          postgresTls: result[0]
            ? {
                ssl: result[0].ssl,
                version: result[0].version,
                cipher: result[0].cipher,
              }
            : null,
        });
      }
      if (route === "/v1/admin/products" && method === "POST")
        return json(
          await shop.saveProduct(
            productCreateInput.parse(await body(req)),
            undefined,
            profile!.id
          ),
          201
        );
      if (route === "/v1/admin/products/draft" && method === "POST") {
        const input = productDraftInput.parse(await body(req));
        if (!productModel)
          throw new AppError(503, "El asistente aún no está disponible");
        await shop.rateLimit("draft:" + profile!.id, 5);
        return json(
          await timing.measure("draft", () =>
            new DraftProductUseCase(
              db,
              productModel,
              productStorage(auth).publicUrl
            ).execute(input, profile!.id)
          )
        );
      }
      const productMatch = route.match(/^\/v1\/admin\/products\/([^/]+)$/);
      if (productMatch && method === "GET")
        return json(
          await db.product.findUniqueOrThrow({
            where: { id: id.parse(productMatch[1]) },
            include: {
              ...productInclude,
              complements: {
                orderBy: { position: "asc" },
                include: { complementary: { include: productInclude } },
              },
            },
          })
        );
      if (productMatch && method === "PUT")
        return json(
          await shop.saveProduct(
            productInput.parse(await body(req)),
            id.parse(productMatch[1]),
            profile!.id
          )
        );
      if (productMatch && method === "PATCH") {
        const { version, isArchived } = archiveInput.parse(await body(req));
        await shop.setProductArchived(
          id.parse(productMatch[1]),
          version,
          isArchived
        );
        return json({ ok: true });
      }
      if (route === "/v1/admin/variants" && method === "POST")
        return json(
          await db.productVariant.create({
            data: variantInput.parse(await body(req)),
          }),
          201
        );
      const variantMatch = route.match(/^\/v1\/admin\/variants\/([^/]+)$/);
      if (variantMatch && method === "PATCH") {
        const { version, ...fields } = variantUpdateInput.parse(
          await body(req)
        );
        await shop.updateVariant(id.parse(variantMatch[1]), version, fields);
        return json({ ok: true });
      }
      if (route === "/v1/admin/stock" && method === "PATCH") {
        await shop.updateStock(stockInput.parse(await body(req)).changes);
        return json({ ok: true });
      }
      if (route === "/v1/admin/orders" && method === "GET") {
        const page = z.coerce
          .number()
          .int()
          .min(1)
          .parse(url.searchParams.get("page") || 1);
        const status = url.searchParams.has("status")
          ? orderStatusInput.parse(url.searchParams.get("status"))
          : undefined;
        const orders = await db.order.findMany({
          where: { status },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          include: { items: true },
          take: 50,
          skip: (page - 1) * 50,
        });
        const now = new Date();
        return json(
          orders.map((order) => ({
            ...order,
            availableActions: orderActions(order, now),
          }))
        );
      }
      const historyMatch = route.match(
        /^\/v1\/admin\/orders\/([^/]+)\/history$/
      );
      if (historyMatch && method === "GET") {
        const orderId = id.parse(historyMatch[1]);
        if (
          !(await db.order.findUnique({
            where: { id: orderId },
            select: { id: true },
          }))
        )
          throw new AppError(404, "Pedido no encontrado");
        return json(
          await db.orderStatusHistory.findMany({
            where: { orderId },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            select: {
              id: true,
              fromStatus: true,
              toStatus: true,
              createdAt: true,
              source: true,
              actorId: true,
            },
          })
        );
      }
      const orderMatch = route.match(/^\/v1\/admin\/orders\/([^/]+)$/);
      if (orderMatch && method === "PATCH") {
        const order = await shop.transition(
          id.parse(orderMatch[1]),
          statusInput.parse(await body(req)).status,
          false,
          profile!.id
        );
        return json({
          ...order,
          availableActions: orderActions(order, new Date()),
        });
      }
      if (route === "/v1/admin/restock" && method === "GET") {
        const f = restockAdminQuery.parse({
          page: url.searchParams.get("page") || undefined,
          status: url.searchParams.get("status") || undefined,
          delivery: url.searchParams.get("delivery") || undefined,
          q: url.searchParams.get("q") || undefined,
        });
        const take = 50;
        // Counts ignore the delivery filter so the chips stay comparable.
        const base: Prisma.RestockSubscriptionWhereInput = {
          ...(f.status ? { status: f.status } : {}),
          ...(f.q
            ? {
                OR: [
                  { email: { contains: f.q, mode: "insensitive" } },
                  {
                    variant: {
                      product: { name: { contains: f.q, mode: "insensitive" } },
                    },
                  },
                ],
              }
            : {}),
        };
        const where: Prisma.RestockSubscriptionWhereInput = f.delivery
          ? { ...base, notifications: { some: { status: f.delivery } } }
          : base;
        const [items, total, ...counts] = await timing.measure("query", () =>
          Promise.all([
            db.restockSubscription.findMany({
              where,
              select: {
                id: true,
                email: true,
                status: true,
                generation: true,
                createdAt: true,
                variant: {
                  select: {
                    size: true,
                    color: true,
                    stock: true,
                    product: { select: { name: true } },
                  },
                },
                notifications: {
                  orderBy: { generation: "desc" },
                  select: {
                    id: true,
                    generation: true,
                    status: true,
                    attempts: true,
                    lastError: true,
                    availableAt: true,
                    sentAt: true,
                    firstAttemptAt: true,
                    createdAt: true,
                  },
                },
              },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              take,
              skip: (f.page - 1) * take,
            }),
            db.restockSubscription.count({ where }),
            ...notificationStatuses.map((status) =>
              db.restockSubscription.count({
                where: { ...base, notifications: { some: { status } } },
              })
            ),
          ])
        );
        const now = new Date();
        return json({
          items: items.map((s) => ({
            ...s,
            notifications: s.notifications.map((n) => ({
              ...n,
              retry: retryEligibility(n, s.status, now),
            })),
          })),
          total,
          page: f.page,
          pages: Math.ceil(total / take),
          counts: Object.fromEntries(
            notificationStatuses.map((status, i) => [status, counts[i]])
          ),
        });
      }
      if (route === "/v1/admin/restock/retry" && method === "POST") {
        const { notificationId, force } = retryInput.parse(await body(req));
        return json(
          await shop.restockRetries().retryOne(notificationId, force)
        );
      }
      if (route === "/v1/admin/restock/retry-failed" && method === "POST") {
        return json(await shop.restockRetries().retryAllReady());
      }
      if (route === "/v1/admin/whatsapp/channels" && method === "GET")
        return json(await whatsapp.channels.list());
      if (route === "/v1/admin/whatsapp/channels" && method === "POST")
        return json(
          await whatsapp.channels.create(channelInput.parse(await body(req))),
          201
        );
      const channelMatch = route.match(
        /^\/v1\/admin\/whatsapp\/channels\/([^/]+)(\/test)?$/
      );
      if (channelMatch && method === "PUT" && !channelMatch[2])
        return json(
          await whatsapp.channels.update(
            id.parse(channelMatch[1]),
            channelUpdateInput.parse(await body(req))
          )
        );
      if (channelMatch && method === "POST" && channelMatch[2])
        return json(await whatsapp.channels.test(id.parse(channelMatch[1])));
      if (route === "/v1/admin/whatsapp/conversations" && method === "GET")
        return json(
          await whatsapp.inbox.list(
            conversationsQuery.parse(Object.fromEntries(url.searchParams))
          )
        );
      const conversationMatch = route.match(
        /^\/v1\/admin\/whatsapp\/conversations\/([^/]+)(?:\/(reply|release|take-over))?$/
      );
      if (conversationMatch && method === "GET" && !conversationMatch[2])
        return json(
          await whatsapp.inbox.detail(id.parse(conversationMatch[1]))
        );
      if (conversationMatch && method === "POST" && conversationMatch[2]) {
        const conversationId = id.parse(conversationMatch[1]);
        if (conversationMatch[2] === "reply") {
          const v = operatorReplyInput.parse(await body(req));
          const detail = await whatsapp.inbox.reply(
            conversationId,
            v.text,
            v.version,
            profile!.id
          );
          // Sent right away; `jobs` retries if Meta is unavailable.
          await whatsapp.outbox
            .execute({ conversationId })
            .catch(() => undefined);
          return json(detail);
        }
        const { version } = conversationVersionInput.parse(await body(req));
        return json(
          conversationMatch[2] === "release"
            ? await whatsapp.inbox.release(conversationId, version, profile!.id)
            : await whatsapp.inbox.takeOver(
                conversationId,
                version,
                profile!.id
              )
        );
      }
      if (route === "/v1/admin/finances/dashboard" && method === "GET")
        return json(
          await finances.dashboard(
            financialQuery.parse(Object.fromEntries(url.searchParams))
          )
        );
      if (route === "/v1/admin/finances/settings" && method === "GET") {
        const settings = await db.financialSettings.findUniqueOrThrow({
          where: { id: 1 },
        });
        return json({
          lowMarginThreshold: settings.lowMarginThreshold.toFixed(2),
          version: settings.version,
        });
      }
      if (route === "/v1/admin/finances/settings" && method === "PUT") {
        const v = financialSettingsInput.parse(await body(req));
        return json(
          await shop.atomic(async (tx) => {
            const changed = await tx.financialSettings.updateMany({
              where: { id: 1, version: v.version },
              data: {
                lowMarginThreshold: v.lowMarginThreshold,
                version: { increment: 1 },
              },
            });
            if (!changed.count)
              throw new AppError(
                409,
                "El umbral cambió. Recarga antes de guardar."
              );
            return tx.financialSettings.findUniqueOrThrow({ where: { id: 1 } });
          })
        );
      }
      if (
        /^\/v1\/admin\/finances\/products\/[^/]+$/.test(route) &&
        method === "PATCH"
      ) {
        const productId = id.parse(route.split("/").pop());
        return json(
          (
            await finances.save(
              productId,
              financialPricesInput.parse(await body(req))
            )
          ).row
        );
      }
      if (route === "/v1/admin/finances" && method === "GET") {
        const page = z.coerce
          .number()
          .int()
          .min(1)
          .parse(url.searchParams.get("page") || 1);
        const rows = await db.product.findMany({
          include: { financial: true },
          orderBy: { name: "asc" },
          take: 50,
          skip: (page - 1) * 50,
        });
        return json(
          rows.map((p) => ({
            id: p.id,
            name: p.name,
            salePrice: p.salePrice,
            costPrice: p.financial?.costPrice ?? null,
            margin: p.financial
              ? (() => {
                  const row = calculateFinancialRow(p, new Prisma.Decimal(30));
                  return {
                    amount: Number(row.amount),
                    percent: row.percent === null ? null : Number(row.percent),
                  };
                })()
              : null,
          }))
        );
      }
      if (route === "/v1/admin/finances" && method === "PUT") {
        const v = z
          .object({ productId: id, costPrice: money })
          .strict()
          .parse(await body(req));
        return json(
          (await finances.save(v.productId, { costPrice: v.costPrice })).cost
        );
      }
      // ADM-06 · Usuarios: invitations, status and role changes.
      const userRoute = route.match(
        /^\/v1\/admin\/users\/([^/]+)(?:\/(password-link|invitation|role|status))?$/
      );
      const authGateway = new AuthGateway(auth);
      if (route === "/v1/admin/users" && method === "GET") {
        const query = usersQuery.parse({
          page: url.searchParams.get("page") ?? undefined,
          status: url.searchParams.get("status") ?? undefined,
        });
        return json(
          await new ListAdminUsersUseCase(db, authGateway).execute(
            query.page,
            query.status
          )
        );
      }
      if (route === "/v1/admin/users" && method === "POST") {
        const input = inviteUserInput.parse(await body(req));
        return json(
          await new InviteAdminUserUseCase(db, authGateway).invite(
            input.email,
            input.role
          ),
          201
        );
      }
      if (route === "/v1/admin/invitation/accept" && method === "POST")
        return json(
          await new AcceptInvitationUseCase(db, authGateway).execute(
            profile!.id
          )
        );
      if (userRoute) {
        const target = id.parse(userRoute[1]);
        const action = userRoute[2];
        if (action === "password-link" && method === "POST")
          return json(
            await new SendPasswordLinkUseCase(db, authGateway).execute(target)
          );
        if (action === "invitation" && method === "POST")
          return json(
            await new InviteAdminUserUseCase(db, authGateway).resend(target)
          );
        if (!action && method === "DELETE")
          return json(
            await new CancelInvitationUseCase(db, authGateway).execute(
              profile!.id,
              target
            )
          );
        if (action === "role" && method === "PUT") {
          const v = changeRoleInput.parse(await body(req));
          return json(
            await new ChangeAdminUserUseCase(db).role(
              profile!.id,
              target,
              v.role
            )
          );
        }
        if (action === "status" && method === "PUT") {
          const v = changeStatusInput.parse(await body(req));
          return json(
            await new ChangeAdminUserUseCase(db).status(
              profile!.id,
              target,
              v.status
            )
          );
        }
      }
      if (route === "/v1/admin/images" && method === "POST") {
        const bytes = await readLimitedBody(
          req,
          IMAGE_BODY_LIMIT,
          "Máximo 5 MiB por imagen"
        );
        return json(
          await uploadMedia(
            db,
            productStorage(auth),
            bytes,
            req.headers.get("content-type"),
            profile!.id
          ),
          201
        );
      }
      if (/^\/v1\/admin\/images\/[^/]+$/.test(route) && method === "DELETE") {
        await discardMedia(db, id.parse(route.split("/").pop()), profile!.id);
        return json({ ok: true }, 202);
      }
      throw new AppError(404, "Ruta no encontrada");
    } catch (e) {
      if (e instanceof AppError) return json({ error: e.message }, e.status);
      if (e instanceof ProviderError) {
        console.error("stripe failure", e.status);
        return json(
          { error: "No pudimos abrir el pago en línea; inténtalo de nuevo" },
          502
        );
      }
      if (e instanceof z.ZodError)
        return json(
          {
            error: "Datos inválidos",
            issues: e.issues.map((i) => ({ path: i.path, message: i.message })),
          },
          400
        );
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2003", "P2025"].includes(e.code)
      )
        return json(
          {
            error:
              e.code === "P2002"
                ? "Ya existe esa dirección del producto, SKU o combinación de talla y color"
                : "El registro cambió o tiene relaciones inválidas",
          },
          409
        );
      console.error("api failure", e instanceof Error ? e.name : "unknown");
      return json({ error: "No se pudo completar la operación" }, 500);
    }
  };
}
