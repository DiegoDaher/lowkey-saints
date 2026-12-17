import type { PrismaClient } from "../supabase/functions/_shared/generated/prisma/client.ts";
import { ShopService } from "../supabase/functions/_shared/service.ts";
import type { StripeGateway } from "../supabase/functions/_shared/payments/infra/StripeGateway.ts";

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

type Handler = (req: Request) => Promise<Response>;
type HandlerFactory = (
  db: PrismaClient,
  auth: undefined,
  stripe: StripeGateway | null
) => Handler;

const SECRET = "whsec_local_test_only";

async function signed(body: string) {
  const t = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`${t}.${body}`)
    )
  );
  return (
    `t=${t},v1=` +
    Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("")
  );
}

/** Stripe Checkout (card + SPEI): order creation, webhook reconciliation, expiry. */
export async function paymentsIntegration(
  db: PrismaClient,
  createApiHandler: HandlerFactory
) {
  Deno.env.set("STRIPE_WEBHOOK_SECRET", SECRET);
  Deno.env.set("SITE_URL", "https://shop.example.com");
  Deno.env.set("WHATSAPP_PHONE", "526181234567");
  const calls: string[] = [];
  let sessions = 0;
  const created = new Map<string, { id: string; url: string }>();
  const stripe: StripeGateway = {
    createCheckoutSession(r) {
      calls.push("create:" + r.idempotencyKey);
      // Like Stripe: same idempotency key, same session.
      if (!created.has(r.idempotencyKey)) {
        const id = "cs_test_" + ++sessions;
        created.set(r.idempotencyKey, {
          id,
          url: "https://checkout.stripe.com/c/pay/" + id,
        });
      }
      return Promise.resolve(created.get(r.idempotencyKey)!);
    },
    paymentInstructionsUrl: (pi) =>
      Promise.resolve("https://payments.stripe.com/instructions/" + pi),
    expireCheckoutSession: (id) => (
      calls.push("expire:" + id),
      Promise.resolve()
    ),
    cancelPaymentIntent: (id) => (
      calls.push("cancel:" + id),
      Promise.resolve()
    ),
  };
  const handler = createApiHandler(db, undefined, stripe);
  const shop = new ShopService(db, stripe);

  async function product(stock: number) {
    return db.productVariant.create({
      data: {
        size: "M",
        color: "Negro",
        sku: crypto.randomUUID(),
        stock,
        product: {
          create: {
            name: "Stripe test",
            slug: crypto.randomUUID(),
            salePrice: "450.50",
          },
        },
      },
    });
  }
  async function checkout(
    variantId: string,
    key = crypto.randomUUID(),
    extra = {}
  ) {
    return handler(
      new Request("http://local/functions/v1/api/v1/orders", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": crypto.randomUUID(),
        },
        body: JSON.stringify({
          idempotencyKey: key,
          clientName: "Ana",
          clientPhone: String(Math.floor(1e9 + Math.random() * 8e9)),
          items: [{ variantId, quantity: 1 }],
          paymentMethod: "STRIPE",
          clientEmail: "ana@example.com",
          ...extra,
        }),
      })
    );
  }
  let n = 0;
  async function webhook(
    type: string,
    object: Record<string, unknown>,
    id = "evt_" + ++n + "_" + crypto.randomUUID(),
    signature?: string
  ) {
    const body = JSON.stringify({
      id,
      type,
      data: { object: { object: "checkout.session", ...object } },
    });
    return handler(
      new Request("http://local/functions/v1/api/v1/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": signature ?? (await signed(body)) },
        body,
      })
    );
  }
  const stock = async (id: string) =>
    (await db.productVariant.findUniqueOrThrow({ where: { id } })).stock;
  const orderOf = (id: string) => db.order.findUniqueOrThrow({ where: { id } });

  // Email is mandatory for Stripe.
  const v0 = await product(5);
  assert(
    (await checkout(v0.id, undefined, { clientEmail: undefined })).status ===
      400,
    "stripe needs email"
  );

  // Card: completed + paid confirms; replay keeps the same session.
  const v1 = await product(2);
  const key = crypto.randomUUID();
  const res = await checkout(v1.id, key, { clientPhone: "6180000001" });
  assert(res.status === 201, "stripe order created " + res.status);
  const receipt = await res.json();
  assert(
    receipt.checkoutUrl?.startsWith("https://checkout.stripe.com/"),
    "checkout url"
  );
  assert(receipt.paymentMethod === "STRIPE", "receipt method");
  // A retried request returns the same order and the same Checkout session.
  const replay = await (
    await checkout(v1.id, key, { clientPhone: "6180000001" })
  ).json();
  assert(
    replay.id === receipt.id && replay.checkoutUrl === receipt.checkoutUrl,
    "replay keeps session"
  );
  const changed = await checkout(v1.id, key, { clientPhone: "6180000002" });
  assert(changed.status === 409, "changed replay rejected");
  let o1 = await orderOf(receipt.id);
  assert(
    o1.stripeCheckoutSessionId === "cs_test_1" &&
      o1.clientEmail === "ana@example.com",
    "session saved"
  );
  assert((await stock(v1.id)) === 1, "stock reserved");

  const manual = await shop
    .transition(o1.id, "CONFIRMED", false, null)
    .catch((e) => e);
  assert(manual?.status === 409, "manual confirm refused for stripe");

  const badSig = await webhook(
    "checkout.session.completed",
    { id: "cs_test_1" },
    undefined,
    "t=1,v1=00"
  );
  assert(badSig.status === 400, "invalid signature rejected");

  const paidEvent = "evt_paid_" + crypto.randomUUID();
  const paid = await webhook(
    "checkout.session.completed",
    {
      id: "cs_test_1",
      payment_status: "paid",
      payment_intent: "pi_card",
      client_reference_id: o1.id,
    },
    paidEvent
  );
  assert(
    paid.status === 200 && (await paid.json()).result === "applied",
    "paid applied"
  );
  o1 = await orderOf(o1.id);
  assert(
    o1.status === "CONFIRMED" &&
      o1.paymentStatus === "PAID" &&
      o1.paidAt &&
      o1.stripePaymentIntentId === "pi_card",
    "card confirmed"
  );
  const history = await db.orderStatusHistory.findMany({
    where: { orderId: o1.id, source: "PAYMENT" },
  });
  assert(
    history.length === 1 && history[0].toStatus === "CONFIRMED",
    "payment history"
  );
  const dup = await webhook(
    "checkout.session.completed",
    { id: "cs_test_1", payment_status: "paid", payment_intent: "pi_card" },
    paidEvent
  );
  assert((await dup.json()).result === "duplicate", "redelivery is a no-op");

  // SPEI: completed + unpaid waits, async success confirms (even after expiresAt).
  const v2 = await product(1);
  const spei = await (await checkout(v2.id)).json();
  const sid = (await orderOf(spei.id)).stripeCheckoutSessionId!;
  await webhook("checkout.session.completed", {
    id: sid,
    payment_status: "unpaid",
    payment_intent: "pi_spei",
  });
  let o2 = await orderOf(spei.id);
  assert(
    o2.status === "PENDING_PAYMENT" && o2.paymentStatus === "AWAITING_TRANSFER",
    "awaiting transfer"
  );
  assert(o2.paymentInstructionsUrl?.endsWith("pi_spei"), "instructions saved");
  const pub = await (
    await handler(
      new Request("http://local/functions/v1/api/v1/orders/" + o2.id)
    )
  ).json();
  assert(
    pub.paymentStatus === "AWAITING_TRANSFER" &&
      !("clientPhone" in pub) &&
      !("clientEmail" in pub),
    "public status without personal data"
  );
  await db.order.update({
    where: { id: o2.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await webhook("checkout.session.async_payment_succeeded", {
    id: sid,
    payment_intent: "pi_spei",
  });
  o2 = await orderOf(o2.id);
  assert(
    o2.status === "CONFIRMED" && o2.paymentStatus === "PAID",
    "spei confirmed after hold time"
  );

  // Abandoned checkout: expired releases stock.
  const v3 = await product(1);
  const gone = await (await checkout(v3.id)).json();
  const sid3 = (await orderOf(gone.id)).stripeCheckoutSessionId!;
  assert((await stock(v3.id)) === 0, "reserved");
  await webhook("checkout.session.expired", { id: sid3 });
  assert(
    (await orderOf(gone.id)).status === "CANCELLED" &&
      (await stock(v3.id)) === 1,
    "expired releases stock"
  );

  // SPEI failure cancels and marks FAILED.
  const v4 = await product(1);
  const failing = await (await checkout(v4.id)).json();
  const sid4 = (await orderOf(failing.id)).stripeCheckoutSessionId!;
  await webhook("checkout.session.async_payment_failed", {
    id: sid4,
    payment_intent: "pi_fail",
  });
  const o4 = await orderOf(failing.id);
  assert(
    o4.status === "CANCELLED" && o4.paymentStatus === "FAILED",
    "spei failure"
  );

  // Expiry job releases Stripe too; money arriving later is flagged, not confirmed.
  const v5 = await product(1);
  const late = await (await checkout(v5.id)).json();
  const sid5 = (await orderOf(late.id)).stripeCheckoutSessionId!;
  await webhook("checkout.session.completed", {
    id: sid5,
    payment_status: "unpaid",
    payment_intent: "pi_late",
  });
  await db.order.update({
    where: { id: late.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await shop.expire();
  assert(
    calls.includes("expire:" + sid5) && calls.includes("cancel:pi_late"),
    "expiry releases stripe session and intent"
  );
  await webhook("checkout.session.async_payment_succeeded", {
    id: sid5,
    payment_intent: "pi_late",
  });
  const o5 = await orderOf(late.id);
  assert(
    o5.status === "CANCELLED" && o5.paymentStatus === "PAID_AFTER_EXPIRY",
    "late payment flagged"
  );
  assert((await stock(v5.id)) === 1, "late payment does not re-reserve");

  // SPEI chosen right before expiry, but the webhook lands after cancellation.
  const v6 = await product(1);
  const raced = await (await checkout(v6.id)).json();
  const sid6 = (await orderOf(raced.id)).stripeCheckoutSessionId!;
  await db.order.update({
    where: { id: raced.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await shop.expire();
  await webhook("checkout.session.completed", {
    id: sid6,
    payment_status: "unpaid",
    payment_intent: "pi_raced",
  });
  const o6 = await orderOf(raced.id);
  assert(
    o6.status === "CANCELLED" && o6.paymentStatus === "UNPAID",
    "cancelled order not reopened"
  );
  assert(calls.includes("cancel:pi_raced"), "late SPEI intent cancelled");

  // Unknown or unrelated events are acknowledged.
  const unknown = await webhook("checkout.session.completed", {
    id: "cs_unknown",
    payment_status: "paid",
  });
  assert((await unknown.json()).result === "unknown-order", "unknown session");
  const other = await webhook("customer.created", { id: "cus_1" });
  assert((await other.json()).result === "ignored", "ignored type");

  // Without Stripe configured, online payment is unavailable but WhatsApp works.
  const noStripe = createApiHandler(db, undefined, null);
  const unavailable = await noStripe(
    new Request("http://local/functions/v1/api/v1/orders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": crypto.randomUUID(),
      },
      body: JSON.stringify({
        idempotencyKey: crypto.randomUUID(),
        clientName: "Ana",
        clientPhone: "6181112222",
        items: [{ variantId: v0.id, quantity: 1 }],
        paymentMethod: "STRIPE",
        clientEmail: "ana@example.com",
      }),
    })
  );
  assert(unavailable.status === 503, "stripe not configured");
  console.log("Stripe payment assertions passed");
}
