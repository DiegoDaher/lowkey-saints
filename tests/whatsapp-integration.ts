import type { PrismaClient } from "../supabase/functions/_shared/generated/prisma/client.ts";
import { ShopService } from "../supabase/functions/_shared/service.ts";
import { createWhatsAppHandler } from "../supabase/functions/whatsapp/handler.ts";
import { createWhatsAppBot } from "../supabase/functions/_shared/whatsapp/bot.ts";
import type {
  GatewayFactory,
  MessagingGateway,
} from "../supabase/functions/_shared/whatsapp/infra/MessagingGateway.ts";
import type { OutboundMessage } from "../supabase/functions/_shared/whatsapp/domain/OutboundMessage.ts";

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

type Handler = (req: Request) => Promise<Response>;
type ApiFactory = (db: PrismaClient) => Handler;

const APP_SECRET = "meta_app_secret_local_test_only";
const PHONE_ID = "1234567890";

async function sign(body: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(APP_SECRET),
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

/** WhatsApp Cloud API bot: webhook, state machine, holds, outbox, inbox, numbers. */
export async function whatsappIntegration(
  db: PrismaClient,
  createApiHandler: ApiFactory
) {
  Deno.env.set("WHATSAPP_APP_SECRET", APP_SECRET);
  Deno.env.set("WHATSAPP_VERIFY_TOKEN", "verify-local");
  Deno.env.set("WHATSAPP_PHONE", "520000000000");
  const sent: { to: string; message: OutboundMessage }[] = [];
  const gateway: MessagingGateway = {
    send(to, message) {
      sent.push({ to, message });
      return Promise.resolve("wamid.out." + sent.length);
    },
    markRead: () => Promise.resolve(),
    phoneNumberInfo: () =>
      Promise.resolve({
        displayPhone: "526181112233",
        verifiedName: "Lowkey",
        qualityRating: "GREEN",
      }),
  };
  const gateways: GatewayFactory = () => gateway;
  const handler = createWhatsAppHandler(db, { stripe: null, gateways });
  const shop = new ShopService(db);
  const bot = createWhatsAppBot({
    db,
    shop,
    stripe: null,
    gateways,
    siteUrl: null,
    mailer: null,
  });

  const channel = await bot.channels.create({
    label: "Principal",
    phoneNumberId: PHONE_ID,
    displayPhone: "526181112233",
    graphApiVersion: "v23.0",
    accessTokenSecret: "WHATSAPP_ACCESS_TOKEN",
    mode: "LIVE",
    isDefault: true,
    settings: {
      storeName: "Lowkey Saints",
      greeting: "Hola, soy un asistente automático.",
      handoffMessage: "Te atiende el equipo.",
      businessHours: "10 a 19",
      llmEnabled: false,
    },
  });

  const variant = await db.productVariant.create({
    data: {
      size: "M",
      color: "Negro",
      sku: crypto.randomUUID(),
      stock: 3,
      product: {
        create: {
          name: "WhatsApp hoodie",
          slug: crypto.randomUUID(),
          salePrice: "899.00",
        },
      },
    },
  });

  let ts = Math.floor(Date.now() / 1000) - 600;
  const waId = "5216180000001";
  function payload(
    content: Record<string, unknown>,
    wamid = "wamid.in." + crypto.randomUUID(),
    phoneId = PHONE_ID
  ) {
    return JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              field: "messages",
              value: {
                metadata: { phone_number_id: phoneId },
                contacts: [{ wa_id: waId, profile: { name: "Ana López" } }],
                messages: [
                  {
                    id: wamid,
                    from: waId,
                    timestamp: String(++ts),
                    ...content,
                  },
                ],
              },
            },
          ],
        },
      ],
    });
  }
  async function post(body: string, signature?: string) {
    return handler(
      new Request("http://local/functions/v1/whatsapp", {
        method: "POST",
        headers: { "x-hub-signature-256": signature ?? (await sign(body)) },
        body,
      })
    );
  }
  const tap = (id: string) => ({
    type: "interactive",
    interactive: { type: "button_reply", button_reply: { id, title: id } },
  });
  const conversation = () =>
    db.whatsAppConversation.findFirstOrThrow({
      where: { contact: { waId, channelId: channel.id } },
    });

  // Meta's subscription handshake.
  const ok = await handler(
    new Request(
      "http://local/whatsapp?hub.mode=subscribe&hub.verify_token=verify-local&hub.challenge=12345"
    )
  );
  assert(
    ok.status === 200 && (await ok.text()) === "12345",
    "webhook verification"
  );
  const wrong = await handler(
    new Request(
      "http://local/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1"
    )
  );
  assert(wrong.status === 403, "wrong verify token is refused");

  // Unsigned or tampered deliveries store nothing.
  const forged = payload({ type: "text", text: { body: "hola" } });
  assert(
    (await post(forged, "sha256=" + "0".repeat(64))).status === 401,
    "bad signature refused"
  );
  assert(
    (await db.whatsAppMessage.count()) === 0,
    "nothing stored from a forged delivery"
  );

  // First message: disclosure + menu, opt-in recorded.
  const hello = payload(
    { type: "text", text: { body: "hola" } },
    "wamid.hello"
  );
  assert((await post(hello)).status === 200, "webhook accepted");
  assert(sent.length === 1 && sent[0].to === waId, "welcome sent");
  assert(
    sent[0].message.kind === "buttons" &&
      /asistente automático/.test(sent[0].message.body),
    "automation disclosed"
  );
  const contact = await db.whatsAppContact.findFirstOrThrow({
    where: { waId },
  });
  assert(
    contact.optInAt && contact.profileName === "Ana López",
    "opt-in recorded"
  );

  // Meta redelivers the same message: stored and answered once.
  assert((await post(hello)).status === 200, "redelivery accepted");
  assert(sent.length === 1, "redelivery not answered twice");
  assert(
    (await db.whatsAppMessage.count({ where: { wamid: "wamid.hello" } })) === 1,
    "redelivery stored once"
  );

  // Product → size → quantity → cart → hold → pay in person.
  await post(payload(tap(`p:${variant.productId}:1`)));
  await post(payload(tap(`v:${variant.id}`)));
  await post(payload(tap("q:2")));
  let c = await conversation();
  assert(c.state === "CART", "cart state after quantity, got " + c.state);
  await post(payload(tap("k:hold")));
  const pay = payload(tap("pay:person"), "wamid.pay");
  await post(pay);
  c = await conversation();
  assert(
    c.state === "HANDOFF" && c.orderId,
    "in-person payment hands off with the order"
  );
  const order = await db.order.findUniqueOrThrow({
    where: { id: c.orderId! },
    include: { history: true, items: true },
  });
  assert(
    order.whatsappConversationId === c.id && order.clientPhone === waId,
    "order linked to the chat"
  );
  assert(
    order.clientName === "Ana López" && order.paymentMethod === "WHATSAPP",
    "order uses the profile name"
  );
  assert(order.history[0].source === "WHATSAPP_BOT", "history records the bot");
  assert(
    order.items[0].quantity === 2 && order.totalAmount.toString() === "1798",
    "server-side price: " + order.totalAmount
  );
  assert(
    (await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } }))
      .stock === 1,
    "stock reserved"
  );
  await post(pay);
  assert(
    (await db.order.count({ where: { whatsappConversationId: c.id } })) === 1,
    "redelivered pay tap holds once"
  );

  // While handed off the bot stays quiet.
  const before = sent.length;
  await post(payload({ type: "text", text: { body: "¿sigues ahí?" } }));
  assert(sent.length === before, "bot quiet during handoff");

  // The team answers inside the 24 h window, then gives the chat back.
  const operator = crypto.randomUUID();
  c = await conversation();
  const replied = await bot.inbox.reply(
    c.id,
    "Hola Ana, te esperamos en Punto Guadiana.",
    c.version,
    operator
  );
  await bot.outbox.execute({ conversationId: c.id });
  assert(sent.at(-1)?.message.kind === "text", "operator reply sent");
  assert(
    replied.messages.some((m) => m.fromOperator),
    "operator reply in the history"
  );
  let stale = false;
  await bot.inbox
    .release(c.id, c.version, operator)
    .catch(() => (stale = true));
  assert(stale, "a stale version is refused");
  const fresh = await conversation();
  await bot.inbox.release(fresh.id, fresh.version, operator);
  assert((await conversation()).state === "IDLE", "released to the bot");
  const events = await db.whatsAppConversationEvent.findMany({
    where: { conversationId: c.id, actorId: operator },
  });
  assert(events.length === 2, "operator actions audited");

  // Payment notice reaches the chat inside the window.
  const notices = sent.length;
  await bot.notifier.paymentChanged(order.id, "PAID");
  await bot.outbox.execute({ conversationId: c.id });
  assert(
    sent.length === notices + 1 && sent.at(-1)?.message.kind === "text",
    "payment notice sent"
  );

  // Opt-out is honored: one confirmation, then silence.
  await post(payload({ type: "text", text: { body: "BAJA" } }));
  const afterStop = sent.length;
  await post(payload(tap("m:cat")));
  assert(sent.length === afterStop, "no messages after opt-out");
  assert(
    (await db.whatsAppContact.findFirstOrThrow({ where: { waId } })).optedOutAt,
    "opt-out stored"
  );
  await post(payload({ type: "text", text: { body: "ALTA" } }));
  assert(sent.length === afterStop + 1, "opt-in answered");

  // SHADOW: processed and stored, never sent.
  await bot.channels.update(channel.id, {
    mode: "SHADOW",
    version: (await bot.channels.list())[0].version,
  });
  const shadowBefore = sent.length;
  await post(payload(tap("m:cat")));
  assert(sent.length === shadowBefore, "shadow mode sends nothing");
  assert(
    (await db.whatsAppMessage.count({ where: { status: "SKIPPED_SHADOW" } })) >=
      1,
    "shadow replies stored"
  );

  // OFF and unknown numbers are ignored.
  await bot.channels.update(channel.id, {
    mode: "OFF",
    version: (await bot.channels.list())[0].version,
  });
  const offBefore = await db.whatsAppMessage.count();
  await post(payload({ type: "text", text: { body: "hola" } }));
  await post(
    payload({ type: "text", text: { body: "hola" } }, undefined, "999999999")
  );
  assert(
    (await db.whatsAppMessage.count()) === offBefore,
    "off/unknown numbers store nothing"
  );

  // Switching numbers is data: the new default drives wa.me and the contact page.
  const api = createApiHandler(db);
  const contactRes = await api(
    new Request("http://local/functions/v1/api/v1/store/contact")
  );
  assert(
    (await contactRes.json()).whatsappPhone === "520000000000",
    "OFF default falls back to WHATSAPP_PHONE"
  );
  const second = await bot.channels.create({
    label: "Nuevo",
    phoneNumberId: "2223334445",
    displayPhone: "526189998877",
    graphApiVersion: "v23.0",
    accessTokenSecret: "WHATSAPP_ACCESS_TOKEN",
    mode: "SHADOW",
    isDefault: true,
    settings: {
      storeName: "Lowkey Saints",
      greeting: "Hola",
      handoffMessage: "Equipo",
      businessHours: "10 a 19",
      llmEnabled: false,
    },
  });
  const channels = await bot.channels.list();
  assert(
    channels.filter((x) => x.isDefault).length === 1 &&
      channels[0].id === second.id,
    "single default number"
  );
  const orderRes = await api(
    new Request("http://local/functions/v1/api/v1/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": crypto.randomUUID(),
      },
      body: JSON.stringify({
        idempotencyKey: crypto.randomUUID(),
        clientName: "Web",
        clientPhone: "6181234567",
        items: [{ variantId: variant.id, quantity: 1 }],
      }),
    })
  );
  const receipt = await orderRes.json();
  assert(
    orderRes.status === 201 &&
      receipt.whatsappUrl.startsWith("https://wa.me/526189998877"),
    "wa.me uses the new default number"
  );
  let duplicate = 0;
  await bot.channels
    .create({
      label: "Copia",
      phoneNumberId: second.phoneNumberId,
      displayPhone: "526180000000",
      graphApiVersion: "v23.0",
      accessTokenSecret: "WHATSAPP_ACCESS_TOKEN",
      mode: "OFF",
      isDefault: false,
      settings: second.settings,
    })
    .catch((e) => (duplicate = e.status));
  assert(duplicate === 409, "phone_number_id is unique");
  const tested = await bot.channels.test(second.id);
  assert(
    tested.channel.verifiedName === "Lowkey",
    "connection test refreshes the number"
  );
}
