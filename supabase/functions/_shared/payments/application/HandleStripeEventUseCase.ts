import { Prisma } from "../../generated/prisma/client.ts";
import type { ShopService } from "../../service.ts";
import {
  decideStripeEvent,
  type StripeEvent,
} from "../domain/StripeEventPolicy.ts";
import type { StripeGateway } from "../infra/StripeGateway.ts";
import type { OrderNotifier } from "../../whatsapp/application/NotifyOrderPaymentUseCase.ts";

export type StripeEventResult =
  "applied" | "duplicate" | "ignored" | "unknown-order";

/**
 * Applies a verified Stripe webhook event to its order. The event id is stored
 * in the same transaction as the change, so a redelivery does nothing.
 */
export class HandleStripeEventUseCase {
  constructor(
    private readonly shop: ShopService,
    private readonly stripe: StripeGateway | null,
    /** Tells the WhatsApp chat that created the order, if any. */
    private readonly notifier: OrderNotifier | null = null
  ) {}

  async execute(event: StripeEvent): Promise<StripeEventResult> {
    const d = decideStripeEvent(event);
    if (d.outcome === "IGNORE" || !d.sessionId) return "ignored";
    // Looked up outside the transaction: the SPEI instructions need a Stripe call.
    let instructionsUrl: string | null = null;
    if (d.outcome === "AWAITING_TRANSFER" && d.paymentIntentId && this.stripe)
      instructionsUrl = await this.stripe
        .paymentInstructionsUrl(d.paymentIntentId)
        .catch(() => null);
    // A SPEI intent first seen after its order was cancelled must not take money.
    let cancelIntent: string | null = null;
    let notice: { orderId: string; outcome: "PAID" | "FAILED" } | null = null;
    try {
      const result = await this.shop.atomic(async (tx) => {
        cancelIntent = null;
        notice = null;
        await tx.processedStripeEvent.create({
          data: { id: event.id, type: event.type },
        });
        const order = await tx.order.findFirst({
          where: {
            paymentMethod: "STRIPE",
            OR: [
              { stripeCheckoutSessionId: d.sessionId },
              ...(d.orderId
                ? [{ id: d.orderId, stripeCheckoutSessionId: null }]
                : []),
            ],
          },
        });
        if (!order) return "unknown-order";
        const ids = {
          stripeCheckoutSessionId: d.sessionId,
          ...(d.paymentIntentId
            ? { stripePaymentIntentId: d.paymentIntentId }
            : {}),
        };
        if (d.outcome === "PAID") {
          if (order.status !== "CANCELLED" && order.paymentStatus !== "PAID")
            notice = { orderId: order.id, outcome: "PAID" };
          if (order.status === "PENDING_PAYMENT")
            await this.shop.applyTransition(tx, order.id, "CONFIRMED", {
              source: "PAYMENT",
            });
          await tx.order.update({
            where: { id: order.id },
            data: {
              ...ids,
              paidAt: order.paidAt ?? new Date(),
              paymentStatus:
                order.status === "CANCELLED" ? "PAID_AFTER_EXPIRY" : "PAID",
            },
          });
          if (order.status === "CANCELLED")
            console.warn(
              JSON.stringify({ event: "payment.after_expiry", order: order.id })
            );
        } else if (d.outcome === "AWAITING_TRANSFER") {
          if (order.status !== "PENDING_PAYMENT") {
            if (order.status === "CANCELLED") cancelIntent = d.paymentIntentId;
            await tx.order.update({ where: { id: order.id }, data: ids });
            return "applied";
          }
          await tx.order.update({
            where: { id: order.id },
            data: {
              ...ids,
              ...(order.paymentStatus === "UNPAID"
                ? { paymentStatus: "AWAITING_TRANSFER" }
                : {}),
              ...(instructionsUrl
                ? { paymentInstructionsUrl: instructionsUrl }
                : {}),
            },
          });
        } else {
          // FAILED or EXPIRED: release the hold if nothing was paid.
          if (order.status === "PENDING_PAYMENT") {
            await this.shop.applyTransition(tx, order.id, "CANCELLED", {
              source: "PAYMENT",
            });
            notice = { orderId: order.id, outcome: "FAILED" };
          }
          if (order.paymentStatus !== "PAID")
            await tx.order.update({
              where: { id: order.id },
              data: {
                ...ids,
                paymentStatus:
                  d.outcome === "FAILED" ? "FAILED" : order.paymentStatus,
              },
            });
        }
        return "applied";
      });
      if (cancelIntent && this.stripe)
        await this.stripe.cancelPaymentIntent(cancelIntent).catch(() => {
          console.warn(
            JSON.stringify({
              event: "stripe.release_failed",
              intent: cancelIntent,
            })
          );
        });
      const sent = notice as {
        orderId: string;
        outcome: "PAID" | "FAILED";
      } | null;
      if (sent && this.notifier)
        await this.notifier
          .paymentChanged(sent.orderId, sent.outcome)
          .catch(() =>
            console.warn(
              JSON.stringify({
                event: "whatsapp.notice_failed",
                order: sent.orderId,
              })
            )
          );
      return result;
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === "P2002" &&
        (await this.shop.db.processedStripeEvent.findUnique({
          where: { id: event.id },
        }))
      )
        return "duplicate";
      throw e;
    }
  }
}
