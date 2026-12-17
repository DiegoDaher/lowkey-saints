import assert from "node:assert/strict";
import test from "node:test";
import { verifyStripeSignature } from "../supabase/functions/_shared/payments/infra/verifyStripeSignature.ts";
import { decideStripeEvent } from "../supabase/functions/_shared/payments/domain/StripeEventPolicy.ts";
import {
  createStripeGateway,
  formEncode,
  ProviderError,
} from "../supabase/functions/_shared/payments/infra/StripeGateway.ts";
import { requireTransition } from "../supabase/functions/_shared/orders/domain/OrderStateValidator.ts";
import { orderInput } from "../supabase/functions/_shared/contracts.ts";

async function sign(body: string, secret: string, t: number) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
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
  return Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
}

test("Stripe signature: valid, tampered, wrong secret, stale, malformed", async () => {
  const body = '{"id":"evt_1"}';
  const t = 1_800_000_000;
  const v1 = await sign(body, "whsec_test", t);
  const header = `t=${t},v1=deadbeef,v1=${v1}`;
  assert.equal(
    await verifyStripeSignature(body, header, "whsec_test", t),
    true
  );
  assert.equal(
    await verifyStripeSignature(body + " ", header, "whsec_test", t),
    false
  );
  assert.equal(
    await verifyStripeSignature(body, header, "whsec_other", t),
    false
  );
  assert.equal(
    await verifyStripeSignature(body, header, "whsec_test", t + 301),
    false
  );
  assert.equal(await verifyStripeSignature(body, null, "whsec_test", t), false);
  assert.equal(
    await verifyStripeSignature(body, `v1=${v1}`, "whsec_test", t),
    false
  );
});

const session = (over: Record<string, unknown> = {}) => ({
  object: "checkout.session",
  id: "cs_test_1",
  client_reference_id: "order-1",
  payment_intent: "pi_1",
  payment_status: "paid",
  ...over,
});
const event = (type: string, object: Record<string, unknown>) => ({
  id: "evt",
  type,
  data: { object },
});

test("Stripe events map to payment outcomes", () => {
  assert.equal(
    decideStripeEvent(event("checkout.session.completed", session())).outcome,
    "PAID"
  );
  const spei = decideStripeEvent(
    event("checkout.session.completed", session({ payment_status: "unpaid" }))
  );
  assert.deepEqual(spei, {
    outcome: "AWAITING_TRANSFER",
    sessionId: "cs_test_1",
    orderId: "order-1",
    paymentIntentId: "pi_1",
  });
  assert.equal(
    decideStripeEvent(
      event("checkout.session.async_payment_succeeded", session())
    ).outcome,
    "PAID"
  );
  assert.equal(
    decideStripeEvent(event("checkout.session.async_payment_failed", session()))
      .outcome,
    "FAILED"
  );
  assert.equal(
    decideStripeEvent(event("checkout.session.expired", session())).outcome,
    "EXPIRED"
  );
  assert.equal(
    decideStripeEvent(event("charge.refunded", session())).outcome,
    "IGNORE"
  );
  assert.equal(
    decideStripeEvent(
      event("checkout.session.completed", {
        object: "payment_intent",
        id: "pi",
      })
    ).outcome,
    "IGNORE"
  );
  assert.equal(
    decideStripeEvent(
      event(
        "checkout.session.completed",
        session({ client_reference_id: null, metadata: { orderId: "order-2" } })
      )
    ).orderId,
    "order-2"
  );
});

test("form encoding nests objects and arrays like Stripe expects", () => {
  const p = formEncode({
    a: { b: [{ c: 1 }, "x"] },
    skip: undefined,
    n: null,
    ok: true,
  });
  assert.equal(
    decodeURIComponent(p.toString()),
    "a[b][0][c]=1&a[b][1]=x&ok=true"
  );
});

test("Checkout session request: card + SPEI, MXN cents, idempotency key", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const gateway = createStripeGateway({ secretKey: "sk_test_x" }, (async (
    url: string,
    init: RequestInit
  ) => {
    seen = { url, init };
    return Response.json({
      id: "cs_1",
      url: "https://checkout.stripe.com/c/cs_1",
    });
  }) as unknown as typeof fetch);
  const result = await gateway.createCheckoutSession({
    orderId: "o1",
    orderNumber: 7,
    email: "a@b.mx",
    lines: [
      { name: "Hoodie · M · Negro", unitAmountCents: 10025, quantity: 2 },
    ],
    expiresAt: 1_800_000_000,
    successUrl: "https://shop.mx/ok",
    cancelUrl: "https://shop.mx/bolsa",
    idempotencyKey: "checkout:o1",
  });
  assert.deepEqual(result, {
    id: "cs_1",
    url: "https://checkout.stripe.com/c/cs_1",
  });
  assert.equal(seen!.url, "https://api.stripe.com/v1/checkout/sessions");
  const headers = seen!.init.headers as Record<string, string>;
  assert.equal(headers["Idempotency-Key"], "checkout:o1");
  assert.equal(headers.Authorization, "Bearer sk_test_x");
  const form = new URLSearchParams(String(seen!.init.body));
  assert.equal(form.get("payment_method_types[0]"), "card");
  assert.equal(form.get("payment_method_types[1]"), "customer_balance");
  assert.equal(
    form.get("payment_method_options[customer_balance][bank_transfer][type]"),
    "mx_bank_transfer"
  );
  assert.equal(form.get("line_items[0][price_data][unit_amount]"), "10025");
  assert.equal(form.get("line_items[0][price_data][currency]"), "mxn");
  assert.equal(form.get("client_reference_id"), "o1");
  assert.equal(form.get("customer_creation"), "always");
});

test("Stripe errors become ProviderError", async () => {
  const gateway = createStripeGateway({ secretKey: "sk" }, (async () =>
    Response.json(
      { error: { code: "resource_missing" } },
      { status: 404 }
    )) as unknown as typeof fetch);
  await assert.rejects(
    gateway.cancelPaymentIntent("pi"),
    (e) => e instanceof ProviderError && e.status === 404
  );
  const offline = createStripeGateway({ secretKey: "sk" }, (async () => {
    throw new TypeError("network down");
  }) as unknown as typeof fetch);
  await assert.rejects(
    offline.expireCheckoutSession("cs"),
    (e) => e instanceof ProviderError && e.status === null
  );
});

test("payment confirmation may land after the hold expired", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  const past = new Date(now.getTime() - 1);
  assert.throws(() =>
    requireTransition("PENDING_PAYMENT", "CONFIRMED", past, now)
  );
  assert.doesNotThrow(() =>
    requireTransition("PENDING_PAYMENT", "CONFIRMED", past, now, true)
  );
  assert.throws(() =>
    requireTransition("CANCELLED", "CONFIRMED", past, now, true)
  );
});

test("order input: Stripe requires an email; WhatsApp stays the default", () => {
  const base = {
    idempotencyKey: "00000000-0000-4000-8000-000000000001",
    clientName: "Ana",
    clientPhone: "618 123 4567",
    items: [{ variantId: "00000000-0000-4000-8000-000000000002", quantity: 1 }],
  };
  assert.equal(orderInput.parse(base).paymentMethod, "WHATSAPP");
  assert.equal(
    orderInput.safeParse({ ...base, paymentMethod: "STRIPE" }).success,
    false
  );
  const ok = orderInput.parse({
    ...base,
    paymentMethod: "STRIPE",
    clientEmail: " Ana@Mail.MX ",
  });
  assert.equal(ok.clientEmail, "ana@mail.mx");
});
