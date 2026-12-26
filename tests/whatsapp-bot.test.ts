import assert from "node:assert/strict";
import test from "node:test";
import { verifyMetaSignature } from "../supabase/functions/_shared/whatsapp/infra/verifyMetaSignature.ts";
import { parseWebhook } from "../supabase/functions/_shared/whatsapp/domain/InboundMessage.ts";
import {
  buttons,
  list,
  LIMITS,
} from "../supabase/functions/_shared/whatsapp/domain/OutboundMessage.ts";
import {
  addToCart,
  emptyContext,
  parseReplyId,
  readContext,
  replyId,
} from "../supabase/functions/_shared/whatsapp/domain/ConversationContext.ts";
import {
  canTransition,
  cleanName,
  isHandoffExpired,
  isServiceWindowOpen,
  textIntent,
} from "../supabase/functions/_shared/whatsapp/domain/ConversationPolicy.ts";
import { readSettings } from "../supabase/functions/_shared/whatsapp/domain/ChannelSettings.ts";
import {
  cloudGatewayFactory,
  ChannelConfigError,
  createWhatsAppCloudGateway,
  isRetryable,
  ProviderError,
  toCloudPayload,
} from "../supabase/functions/_shared/whatsapp/infra/WhatsAppCloudGateway.ts";
import {
  BotRouter,
  type BotInput,
} from "../supabase/functions/_shared/whatsapp/application/BotRouter.ts";
import type {
  BotStore,
  HoldInput,
} from "../supabase/functions/_shared/whatsapp/application/BotStore.ts";
import { channelUpdateInput } from "../supabase/functions/_shared/whatsapp/contracts.ts";
import {
  adminPermission,
  hasPermission,
} from "../supabase/functions/_shared/admin-access.ts";
import { AppError } from "../supabase/functions/_shared/AppError.ts";

async function metaSignature(body: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))
  );
  return (
    "sha256=" + Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("")
  );
}

test("Meta signature: valid, tampered, wrong secret, missing, malformed", async () => {
  const body = '{"object":"whatsapp_business_account"}';
  const header = await metaSignature(body, "app_secret");
  assert.equal(await verifyMetaSignature(body, header, "app_secret"), true);
  assert.equal(
    await verifyMetaSignature(body + " ", header, "app_secret"),
    false
  );
  assert.equal(await verifyMetaSignature(body, header, "other"), false);
  assert.equal(await verifyMetaSignature(body, null, "app_secret"), false);
  assert.equal(
    await verifyMetaSignature(body, "sha1=abc", "app_secret"),
    false
  );
  assert.equal(await verifyMetaSignature(body, header, ""), false);
});

const value = (messages: unknown[], statuses: unknown[] = []) => ({
  object: "whatsapp_business_account",
  entry: [
    {
      changes: [
        {
          field: "messages",
          value: {
            metadata: { phone_number_id: "1234567890" },
            contacts: [{ wa_id: "5216181234567", profile: { name: "Ana" } }],
            messages,
            statuses,
          },
        },
      ],
    },
  ],
});

test("parseWebhook normalizes every message type and keeps the customer's order", () => {
  const batch = parseWebhook(
    value(
      [
        {
          id: "w3",
          from: "5216181234567",
          timestamp: "300",
          type: "image",
          image: { caption: "comprobante" },
        },
        {
          id: "w1",
          from: "5216181234567",
          timestamp: "100",
          type: "text",
          text: { body: "Hola" },
        },
        {
          id: "w2",
          from: "5216181234567",
          timestamp: "200",
          type: "interactive",
          interactive: {
            type: "list_reply",
            list_reply: { id: "m:cat", title: "Ver catálogo" },
          },
        },
        {
          id: "w4",
          from: "5216181234567",
          timestamp: "400",
          type: "interactive",
          interactive: {
            type: "button_reply",
            button_reply: { id: "k:hold", title: "Apartar" },
          },
        },
        { id: "w5", from: "5216181234567", timestamp: "500", type: "sticker" },
        {
          id: "bad",
          from: "not-a-number",
          timestamp: "600",
          type: "text",
          text: { body: "x" },
        },
      ],
      [
        { id: "out1", status: "delivered", timestamp: "100" },
        {
          id: "out2",
          status: "failed",
          timestamp: "100",
          errors: [{ code: 131047, title: "Re-engagement message" }],
        },
        { id: "out3", status: "weird" },
      ]
    )
  );
  assert.deepEqual(
    batch.messages.map((m) => m.wamid),
    ["w1", "w2", "w3", "w4", "w5"]
  );
  assert.equal(batch.messages[0].profileName, "Ana");
  assert.equal(batch.messages[0].phoneNumberId, "1234567890");
  assert.deepEqual(batch.messages[0].content, { type: "text", text: "Hola" });
  assert.deepEqual(batch.messages[1].content, {
    type: "reply",
    id: "m:cat",
    title: "Ver catálogo",
  });
  assert.deepEqual(batch.messages[2].content, {
    type: "media",
    mediaType: "image",
    caption: "comprobante",
  });
  assert.equal(batch.messages[3].content.type, "reply");
  assert.deepEqual(batch.messages[4].content, {
    type: "unsupported",
    mediaType: "sticker",
  });
  assert.equal(batch.statuses.length, 2);
  assert.equal(batch.statuses[1].error, "131047 Re-engagement message");
  assert.deepEqual(parseWebhook({ object: "page" }), {
    messages: [],
    statuses: [],
  });
  assert.deepEqual(parseWebhook(null), { messages: [], statuses: [] });
});

test("outbound builders respect WhatsApp limits", () => {
  assert.throws(() => buttons("x", []));
  assert.throws(() =>
    buttons(
      "x",
      [1, 2, 3, 4].map((n) => ({ id: "b" + n, title: "B" }))
    )
  );
  const b = buttons("x", [
    { id: "a", title: "Un título demasiado largo para botón" },
  ]);
  assert.ok(
    b.kind === "buttons" && b.buttons[0].title.length <= LIMITS.buttonTitle
  );
  assert.throws(() =>
    list(
      "x",
      "Ver",
      "S",
      Array.from({ length: 11 }, (_, i) => ({ id: "r" + i, title: "R" }))
    )
  );
  const l = list("x", "Ver", "S", [
    { id: "r", title: "x".repeat(40), description: "y".repeat(100) },
  ]);
  assert.ok(
    l.kind === "list" &&
      l.rows[0].title.length <= 24 &&
      l.rows[0].description!.length <= 72
  );
  assert.deepEqual(toCloudPayload("521", b), {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: "521",
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: "x" },
      action: {
        buttons: [
          {
            type: "reply",
            reply: {
              id: "a",
              title: b.kind === "buttons" ? b.buttons[0].title : "",
            },
          },
        ],
      },
    },
  });
});

const P = "11111111-1111-4111-8111-111111111111";
const V = "22222222-2222-4222-8222-222222222222";

test("reply ids round-trip and reject tampering", () => {
  assert.deepEqual(parseReplyId(replyId.category("sudaderas", 2)), {
    type: "category",
    slug: "sudaderas",
    page: 2,
  });
  assert.deepEqual(parseReplyId(replyId.category(null)), {
    type: "category",
    slug: null,
    page: 1,
  });
  assert.deepEqual(parseReplyId(replyId.product(P)), {
    type: "product",
    productId: P,
    page: 1,
  });
  assert.deepEqual(parseReplyId(replyId.variant(V)), {
    type: "variant",
    variantId: V,
  });
  assert.deepEqual(parseReplyId(replyId.quantity(3)), {
    type: "quantity",
    quantity: 3,
  });
  assert.deepEqual(parseReplyId("pay:online"), {
    type: "pay",
    method: "STRIPE",
  });
  for (const bad of [
    "q:0",
    "q:21",
    "p:not-a-uuid:1",
    "c:../x:1",
    "c:a:0",
    "k:steal",
    "zzz",
  ])
    assert.equal(parseReplyId(bad), null, bad);
});

test("cart merges lines and enforces order limits", () => {
  const one = addToCart(emptyContext(), {
    variantId: V,
    quantity: 2,
    label: "A",
  });
  assert.ok(typeof one === "object");
  const two = addToCart(one, { variantId: V, quantity: 3, label: "A" });
  assert.ok(
    typeof two === "object" &&
      two.cart.length === 1 &&
      two.cart[0].quantity === 5
  );
  assert.equal(two.cartVersion, 2);
  assert.equal(
    addToCart(two, { variantId: V, quantity: 16, label: "A" }),
    "too-many"
  );
  let full = emptyContext();
  for (let i = 0; i < 10; i++) {
    const r = addToCart(full, {
      variantId: `22222222-2222-4222-8222-2222222222${String(i).padStart(2, "0")}`,
      quantity: 1,
      label: "x",
    });
    assert.ok(typeof r === "object");
    full = r;
  }
  assert.equal(
    addToCart(full, { variantId: V, quantity: 1, label: "x" }),
    "full"
  );
  assert.deepEqual(readContext({ cart: "garbage" }), emptyContext());
});

test("conversation policy: transitions, keywords, windows", () => {
  assert.equal(canTransition("CART", "PAYMENT_PENDING"), true);
  assert.equal(canTransition("BROWSING", "PAYMENT_PENDING"), false);
  assert.equal(canTransition("HANDOFF", "IDLE"), false);
  assert.equal(textIntent("BAJA"), "opt-out");
  assert.equal(textIntent(" Stop "), "opt-out");
  assert.equal(textIntent("alta"), "opt-in");
  assert.equal(textIntent("Hola!"), "menu");
  assert.equal(textIntent("quiero hablar con un asesor"), "human");
  assert.equal(textIntent("mi pedido no llegó"), "complaint");
  assert.equal(textIntent("tienen sudaderas azules"), "unknown");
  const now = new Date("2026-12-26T12:00:00Z");
  assert.equal(
    isServiceWindowOpen(new Date("2026-12-25T13:00:00Z"), now),
    true
  );
  assert.equal(
    isServiceWindowOpen(new Date("2026-12-25T11:00:00Z"), now),
    false
  );
  assert.equal(isServiceWindowOpen(null, now), false);
  assert.equal(
    isHandoffExpired(new Date("2026-12-25T11:00:00Z"), null, now),
    true
  );
  assert.equal(
    isHandoffExpired(
      new Date("2026-12-25T11:00:00Z"),
      new Date("2026-12-26T10:00:00Z"),
      now
    ),
    false
  );
  assert.equal(cleanName("  María  José "), "María José");
  assert.equal(cleanName("1234"), null);
});

test("channel settings fall back to defaults and updates never inject them", () => {
  const settings = readSettings({ storeName: "" });
  assert.equal(settings.storeName, "Lowkey Saints");
  assert.equal(settings.llmEnabled, false);
  const update = channelUpdateInput.parse({ version: 3, label: "Nuevo" });
  assert.deepEqual(update, { version: 3, label: "Nuevo" });
  assert.throws(() =>
    channelUpdateInput.parse({
      version: 1,
      accessTokenSecret: "STRIPE_SECRET_KEY",
    })
  );
});

test("Cloud API gateway: sends, classifies errors and guards secret names", async () => {
  const calls: { url: string; body: unknown; auth: string | null }[] = [];
  const send = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      body: init?.body ? JSON.parse(String(init.body)) : null,
      auth: new Headers(init?.headers).get("authorization"),
    });
    return Response.json({ messages: [{ id: "wamid.OUT" }] });
  }) as typeof fetch;
  const gateway = createWhatsAppCloudGateway(
    {
      phoneNumberId: "1234567890",
      graphApiVersion: "v23.0",
      accessToken: "tok",
    },
    send
  );
  assert.equal(
    await gateway.send("5216181234567", { kind: "text", text: "Hola" }),
    "wamid.OUT"
  );
  assert.equal(
    calls[0].url,
    "https://graph.facebook.com/v23.0/1234567890/messages"
  );
  assert.equal(calls[0].auth, "Bearer tok");
  const failing = (code: number, status: number) =>
    createWhatsAppCloudGateway(
      {
        phoneNumberId: "1234567890",
        graphApiVersion: "v23.0",
        accessToken: "tok",
      },
      (async () =>
        Response.json(
          { error: { code } },
          { status }
        )) as unknown as typeof fetch
    );
  const throttled = await failing(131056, 400)
    .send("1", { kind: "text", text: "x" })
    .catch((e) => e);
  assert.ok(throttled instanceof ProviderError && isRetryable(throttled));
  const outside = await failing(131047, 400)
    .send("1", { kind: "text", text: "x" })
    .catch((e) => e);
  assert.ok(outside instanceof ProviderError && !isRetryable(outside));
  const down = await failing(1, 503)
    .send("1", { kind: "text", text: "x" })
    .catch((e) => e);
  assert.ok(isRetryable(down));
  const factory = cloudGatewayFactory(
    (name) => (name === "WHATSAPP_ACCESS_TOKEN" ? "tok" : undefined),
    send
  );
  assert.throws(
    () =>
      factory({
        phoneNumberId: "1234567890",
        graphApiVersion: "v23.0",
        accessTokenSecret: "STRIPE_SECRET_KEY",
      }),
    ChannelConfigError
  );
  assert.throws(
    () =>
      factory({
        phoneNumberId: "1234567890",
        graphApiVersion: "v23.0",
        accessTokenSecret: "WHATSAPP_ACCESS_TOKEN_2",
      }),
    /Falta el secreto/
  );
  assert.ok(
    factory({
      phoneNumberId: "1234567890",
      graphApiVersion: "v23.0",
      accessTokenSecret: "WHATSAPP_ACCESS_TOKEN",
    })
  );
});

test("only ADMIN configures numbers; operators answer chats", () => {
  const config = adminPermission("/v1/admin/whatsapp/channels", "POST");
  const test = adminPermission(`/v1/admin/whatsapp/channels/${P}/test`, "POST");
  const reply = adminPermission(
    `/v1/admin/whatsapp/conversations/${P}/reply`,
    "POST"
  );
  assert.equal(config, "whatsapp:config");
  assert.equal(test, "whatsapp:config");
  assert.equal(reply, "whatsapp:inbox");
  assert.equal(
    adminPermission(`/v1/admin/whatsapp/conversations/${P}/delete`, "POST"),
    null
  );
  assert.equal(hasPermission("OPERATOR", "whatsapp:config"), false);
  assert.equal(hasPermission("OPERATOR", "whatsapp:inbox"), true);
  assert.equal(hasPermission("ADMIN", "whatsapp:config"), true);
});

// ---------------------------------------------------------------- router

const money = (n: number) => ({ toString: () => n.toFixed(2) });

function fakeStore(overrides: Partial<BotStore> = {}) {
  const holds: HoldInput[] = [];
  let stock = 5;
  const store: BotStore & { holds: HoldInput[]; setStock(n: number): void } = {
    holds,
    setStock: (n) => (stock = n),
    onlinePayments: true,
    categories: async () => [{ slug: "sudaderas", name: "Sudaderas" }],
    products: async () => ({
      items: [{ id: P, name: "Hoodie", price: money(899) as never }],
      hasMore: false,
    }),
    product: async () => ({
      detail: {
        id: P,
        name: "Hoodie",
        description: "Algodón",
        price: money(899),
        imageUrl: "https://x/img.png",
        pageUrl: "https://shop.example.com/productos/hoodie",
        variants: [{ id: V, size: "M", color: "Negro", stock }],
      },
      hasMore: false,
    }),
    variant: async () =>
      stock > 0 ? { label: "Hoodie · M · Negro", stock } : null,
    cartLines: async (cart) =>
      cart.map((l) => ({ ...l, unitPrice: money(899) as never, stock })),
    hold: async (input) => {
      holds.push(input);
      return {
        id: "order-1",
        orderNumber: 41,
        totalAmount: money(899 * input.cart[0].quantity),
        currency: "MXN",
        expiresAt: new Date("2026-12-27T18:00:00Z"),
      } as never;
    },
    checkoutUrl: async () => "https://checkout.stripe.com/c/pay/cs_1",
    recentOrders: async () => [],
    ...overrides,
  };
  return store;
}

const now = new Date("2026-12-26T18:00:00Z");
function input(
  over: Partial<BotInput> & { content: BotInput["content"] }
): BotInput {
  return {
    conversationId: "conv-1",
    state: "IDLE",
    context: emptyContext(),
    lastActivityAt: now,
    handoffAt: null,
    lastOperatorReplyAt: null,
    contact: {
      waId: "5216181234567",
      profileName: "Ana López",
      optInAt: now,
      optedOutAt: null,
    },
    settings: readSettings({}),
    now,
    ...over,
  };
}
const tap = (id: string) => ({ type: "reply" as const, id, title: "" });
const say = (text: string) => ({ type: "text" as const, text });

test("router: first contact discloses the automation and records the opt-in", async () => {
  const router = new BotRouter(fakeStore());
  const d = await router.decide(
    input({
      content: say("hola"),
      contact: {
        waId: "521",
        profileName: null,
        optInAt: null,
        optedOutAt: null,
      },
    })
  );
  assert.equal(d.state, "IDLE");
  assert.equal(d.contact?.optInAt, now);
  assert.ok(
    d.messages[0].kind === "buttons" &&
      /asistente automático/.test(d.messages[0].body)
  );
  assert.ok(
    d.messages[0].kind === "buttons" && /BAJA/.test(d.messages[0].body)
  );
});

test("router: browse, choose, hold and pay online without a person", async () => {
  const store = fakeStore();
  const router = new BotRouter(store);
  let state: BotInput["state"] = "IDLE";
  let context = emptyContext();
  const step = async (content: BotInput["content"]) => {
    const d = await router.decide(input({ state, context, content }));
    state = d.state;
    context = d.context;
    return d;
  };
  assert.equal((await step(tap(replyId.catalog))).state, "BROWSING");
  const products = await step(tap(replyId.category("sudaderas")));
  assert.ok(products.messages[0].kind === "list");
  const product = await step(tap(replyId.product(P)));
  assert.equal(product.state, "VARIANT_SELECT");
  assert.equal(product.messages[0].kind, "image");
  const qty = await step(tap(replyId.variant(V)));
  assert.equal(context.pendingVariantId, V);
  assert.ok(
    qty.messages[0].kind === "buttons" && qty.messages[0].buttons.length === 3
  );
  const cart = await step(tap(replyId.quantity(2)));
  assert.equal(cart.state, "CART");
  assert.deepEqual(context.cart, [
    { variantId: V, quantity: 2, label: "Hoodie · M · Negro" },
  ]);
  const choice = await step(tap(replyId.cart("hold")));
  assert.ok(
    choice.messages[0].kind === "buttons" &&
      choice.messages[0].buttons[0].id === "pay:online"
  );
  // The WhatsApp profile name is used; only the email is asked.
  const ask = await step(tap("pay:online"));
  assert.equal(ask.state, "AWAITING_DETAILS");
  assert.equal(context.awaiting, "email");
  const invalid = await step(say("no tengo"));
  assert.equal(invalid.trigger, "details:invalid");
  const paid = await step(say("Ana@Example.com"));
  assert.equal(paid.state, "PAYMENT_PENDING");
  assert.equal(paid.orderId, "order-1");
  assert.ok(
    paid.messages[0].kind === "cta_url" &&
      paid.messages[0].url.includes("checkout.stripe.com")
  );
  assert.equal(store.holds.length, 1);
  assert.deepEqual(
    {
      method: store.holds[0].method,
      email: store.holds[0].clientEmail,
      name: store.holds[0].clientName,
      phone: store.holds[0].waId,
    },
    {
      method: "STRIPE",
      email: "ana@example.com",
      name: "Ana López",
      phone: "5216181234567",
    }
  );
  assert.deepEqual(context.cart, []);
});

test("router: WebP-only products are shown with a link preview instead of an image", async () => {
  const base = fakeStore();
  const found = await base.product(P, 1);
  const store = fakeStore({
    product: async () => ({
      ...found!,
      detail: { ...found!.detail, imageUrl: null },
    }),
  });
  const d = await new BotRouter(store).decide(
    input({ content: tap(replyId.product(P)) })
  );
  assert.ok(d.messages[0].kind === "text" && d.messages[0].preview === true);
  assert.ok(
    d.messages[0].kind === "text" &&
      d.messages[0].text.includes("https://shop.example.com/productos/hoodie")
  );
  assert.equal(toCloudPayload("1", d.messages[0]).text?.preview_url, true);
});

test("router: paying in person holds the stock and hands the chat to a person", async () => {
  const store = fakeStore();
  const d = await new BotRouter(store).decide(
    input({
      state: "CART",
      context: {
        ...emptyContext(),
        cart: [{ variantId: V, quantity: 1, label: "Hoodie" }],
        cartVersion: 4,
      },
      content: tap("pay:person"),
    })
  );
  assert.equal(d.state, "HANDOFF");
  assert.equal(d.orderId, "order-1");
  assert.match(d.handoffReason ?? "", /#41/);
  assert.equal(store.holds[0].method, "WHATSAPP");
  assert.equal(store.holds[0].cartVersion, 4);
});

test("router: stock that ran out is reconfirmed before holding", async () => {
  const store = fakeStore({
    hold: async () => {
      throw new AppError(409, "Existencias insuficientes para X");
    },
  });
  store.setStock(1);
  const d = await new BotRouter(store).decide(
    input({
      state: "CART",
      context: {
        ...emptyContext(),
        cart: [{ variantId: V, quantity: 3, label: "Hoodie" }],
        payWith: "WHATSAPP",
      },
      content: tap("pay:person"),
    })
  );
  assert.equal(d.state, "CART");
  assert.equal(d.context.cart[0].quantity, 1);
  assert.ok(
    d.messages[0].kind === "buttons" &&
      /Ajustamos tu bolsa/.test(d.messages[0].body)
  );
  // Tapping "Apartar" with a cart over the stock shows the adjusted cart first.
  const hold = await new BotRouter(store).decide(
    input({
      state: "CART",
      context: {
        ...emptyContext(),
        cart: [{ variantId: V, quantity: 3, label: "Hoodie" }],
      },
      content: tap(replyId.cart("hold")),
    })
  );
  assert.equal(hold.trigger, "cart");
  assert.equal(hold.context.cart[0].quantity, 1);
});

test("router: an old payment button while browsing never charges", async () => {
  const store = fakeStore();
  const d = await new BotRouter(store).decide(
    input({
      state: "BROWSING",
      context: {
        ...emptyContext(),
        cart: [{ variantId: V, quantity: 1, label: "Hoodie" }],
      },
      content: tap("pay:online"),
    })
  );
  assert.equal(d.state, "CART");
  assert.equal(store.holds.length, 0);
});

test("router: opt-out, silence while opted out, opt-in", async () => {
  const router = new BotRouter(fakeStore());
  const out = await router.decide(input({ content: say("BAJA") }));
  assert.ok(out.contact?.optedOutAt);
  assert.equal(out.messages.length, 1);
  const quiet = await router.decide(
    input({
      content: tap(replyId.catalog),
      contact: {
        waId: "521",
        profileName: null,
        optInAt: now,
        optedOutAt: now,
      },
    })
  );
  assert.equal(quiet.messages.length, 0);
  const back = await router.decide(
    input({
      content: say("ALTA"),
      contact: {
        waId: "521",
        profileName: null,
        optInAt: now,
        optedOutAt: now,
      },
    })
  );
  assert.equal(back.contact?.optedOutAt, null);
  assert.ok(back.messages.length > 0);
});

test("router: handoff keeps the bot quiet until it expires", async () => {
  const router = new BotRouter(fakeStore());
  const recent = await router.decide(
    input({
      state: "HANDOFF",
      handoffAt: new Date(now.getTime() - 60_000),
      content: say("hola?"),
    })
  );
  assert.equal(recent.state, "HANDOFF");
  assert.equal(recent.messages.length, 0);
  const old = await router.decide(
    input({
      state: "HANDOFF",
      handoffAt: new Date(now.getTime() - 25 * 3600_000),
      content: say("hola"),
    })
  );
  assert.equal(old.state, "IDLE");
  assert.ok(old.messages.length > 0);
});

test("router: media, complaints and repeated confusion go to a person", async () => {
  const router = new BotRouter(fakeStore());
  const media = await router.decide(
    input({ content: { type: "media", mediaType: "image", caption: "pago" } })
  );
  assert.equal(media.state, "HANDOFF");
  assert.ok(
    media.messages[0].kind === "text" &&
      /no por foto/.test(media.messages[0].text)
  );
  const complaint = await router.decide(
    input({ content: say("tengo un problema con mi pedido") })
  );
  assert.equal(complaint.state, "HANDOFF");
  const first = await router.decide(input({ content: say("asdf") }));
  assert.equal(first.state, "IDLE");
  assert.equal(first.context.misses, 1);
  const second = await router.decide(
    input({ context: first.context, content: say("qwer") })
  );
  assert.equal(second.state, "HANDOFF");
});

test("router: an abandoned conversation restarts after 24 hours", async () => {
  const d = await new BotRouter(fakeStore()).decide(
    input({
      state: "AWAITING_DETAILS",
      context: {
        ...emptyContext(),
        awaiting: "email",
        cart: [{ variantId: V, quantity: 1, label: "x" }],
      },
      lastActivityAt: new Date(now.getTime() - 25 * 3600_000),
      content: say("ana@example.com"),
    })
  );
  // The old email question no longer applies: the text is just unrecognized.
  assert.equal(d.trigger, "fallback");
  assert.deepEqual(d.context.cart, []);
});
