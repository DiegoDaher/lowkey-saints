/**
 * What a Stripe Checkout event means for an order. Pure: the use case applies it.
 * Card payments arrive paid in `completed`; SPEI arrives `unpaid` there and is
 * settled later by `async_payment_succeeded` or `async_payment_failed`.
 */
export type StripeEvent = {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
};

export type PaymentOutcome =
  "PAID" | "AWAITING_TRANSFER" | "FAILED" | "EXPIRED" | "IGNORE";

export type PaymentDecision = {
  outcome: PaymentOutcome;
  sessionId: string | null;
  orderId: string | null;
  paymentIntentId: string | null;
};

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export function decideStripeEvent(event: StripeEvent): PaymentDecision {
  const s = event.data?.object ?? {};
  const metadata = (s.metadata ?? {}) as Record<string, unknown>;
  const base = {
    sessionId: s.object === "checkout.session" ? str(s.id) : null,
    orderId: str(s.client_reference_id) ?? str(metadata.orderId),
    paymentIntentId: str(s.payment_intent),
  };
  if (!base.sessionId) return { ...base, outcome: "IGNORE" };
  switch (event.type) {
    case "checkout.session.completed":
      return {
        ...base,
        outcome: s.payment_status === "unpaid" ? "AWAITING_TRANSFER" : "PAID",
      };
    case "checkout.session.async_payment_succeeded":
      return { ...base, outcome: "PAID" };
    case "checkout.session.async_payment_failed":
      return { ...base, outcome: "FAILED" };
    case "checkout.session.expired":
      return { ...base, outcome: "EXPIRED" };
    default:
      return { ...base, outcome: "IGNORE" };
  }
}
