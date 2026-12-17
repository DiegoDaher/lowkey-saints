/** Minimal Stripe adapter over fetch: no SDK in the Deno bundle, injectable in tests. */
import { ProviderError } from "../../restock/infra/ResendMailer.ts";

export { ProviderError };

export type CheckoutLine = {
  name: string;
  unitAmountCents: number;
  quantity: number;
};

export type CheckoutSessionRequest = {
  orderId: string;
  orderNumber: number;
  email: string;
  lines: CheckoutLine[];
  /** Unix seconds; Stripe accepts 30 min to 24 h from now. */
  expiresAt: number;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
};

export type StripeGateway = {
  createCheckoutSession(
    req: CheckoutSessionRequest
  ): Promise<{ id: string; url: string }>;
  /** Hosted SPEI instructions (CLABE) of a PaymentIntent waiting for funds. */
  paymentInstructionsUrl(paymentIntentId: string): Promise<string | null>;
  expireCheckoutSession(sessionId: string): Promise<void>;
  cancelPaymentIntent(paymentIntentId: string): Promise<void>;
};

/** Flattens to Stripe's form encoding: a[b][0][c]=v. */
export function formEncode(
  value: unknown,
  prefix = "",
  out = new URLSearchParams()
) {
  if (value === undefined || value === null) return out;
  if (Array.isArray(value))
    value.forEach((v, i) => formEncode(v, `${prefix}[${i}]`, out));
  else if (typeof value === "object")
    for (const [k, v] of Object.entries(value))
      formEncode(v, prefix ? `${prefix}[${k}]` : k, out);
  else out.append(prefix, String(value));
  return out;
}

export function createStripeGateway(
  config: { secretKey: string },
  send: typeof fetch = fetch
): StripeGateway {
  async function call(
    method: "GET" | "POST",
    path: string,
    params?: unknown,
    idempotencyKey?: string
  ) {
    let res: Response;
    try {
      res = await send("https://api.stripe.com/v1" + path, {
        method,
        headers: {
          Authorization: "Bearer " + config.secretKey,
          "Content-Type": "application/x-www-form-urlencoded",
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        },
        body:
          method === "POST" ? formEncode(params ?? {}).toString() : undefined,
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) {
      throw new ProviderError(
        null,
        e instanceof Error ? e.message.slice(0, 200) : "Error de red"
      );
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
      throw new ProviderError(
        res.status,
        "Stripe respondió HTTP " +
          res.status +
          (data?.error?.code ? " (" + data.error.code + ")" : "")
      );
    return data;
  }
  return {
    async createCheckoutSession(r) {
      const data = await call(
        "POST",
        "/checkout/sessions",
        {
          mode: "payment",
          locale: "es-419",
          currency: "mxn",
          customer_email: r.email,
          customer_creation: "always",
          client_reference_id: r.orderId,
          metadata: { orderId: r.orderId, orderNumber: r.orderNumber },
          payment_intent_data: {
            metadata: { orderId: r.orderId, orderNumber: r.orderNumber },
          },
          payment_method_types: ["card", "customer_balance"],
          payment_method_options: {
            customer_balance: {
              funding_type: "bank_transfer",
              bank_transfer: { type: "mx_bank_transfer" },
            },
          },
          line_items: r.lines.map((l) => ({
            quantity: l.quantity,
            price_data: {
              currency: "mxn",
              unit_amount: l.unitAmountCents,
              product_data: { name: l.name },
            },
          })),
          expires_at: r.expiresAt,
          success_url: r.successUrl,
          cancel_url: r.cancelUrl,
        },
        r.idempotencyKey
      );
      if (typeof data.id !== "string" || typeof data.url !== "string")
        throw new ProviderError(null, "Respuesta de Stripe incompleta");
      return { id: data.id, url: data.url };
    },
    async paymentInstructionsUrl(paymentIntentId) {
      const pi = await call(
        "GET",
        "/payment_intents/" + encodeURIComponent(paymentIntentId)
      );
      const url =
        pi?.next_action?.display_bank_transfer_instructions
          ?.hosted_instructions_url;
      return typeof url === "string" ? url : null;
    },
    async expireCheckoutSession(sessionId) {
      await call(
        "POST",
        "/checkout/sessions/" + encodeURIComponent(sessionId) + "/expire"
      );
    },
    async cancelPaymentIntent(paymentIntentId) {
      await call(
        "POST",
        "/payment_intents/" + encodeURIComponent(paymentIntentId) + "/cancel"
      );
    },
  };
}

export function stripeGatewayFromEnv(send: typeof fetch = fetch) {
  const secretKey = Deno.env.get("STRIPE_SECRET_KEY");
  return secretKey ? createStripeGateway({ secretKey }, send) : null;
}
