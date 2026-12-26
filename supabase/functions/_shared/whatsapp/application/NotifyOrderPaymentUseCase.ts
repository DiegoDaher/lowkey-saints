import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { paymentNotice } from "../domain/BotMessages.ts";
import { isServiceWindowOpen } from "../domain/ConversationPolicy.ts";
import { enqueue } from "./outbox.ts";

type Atomic = <T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>
) => Promise<T>;

export type OrderNotifier = {
  paymentChanged(orderId: string, outcome: "PAID" | "FAILED"): Promise<void>;
};

/**
 * Tells the chat that created an order how its payment ended. Free-form
 * messages are only allowed inside the 24 h window; outside it this needs an
 * approved template (phase 3), so it is only logged.
 */
export class NotifyOrderPaymentUseCase implements OrderNotifier {
  constructor(
    private readonly db: PrismaClient,
    private readonly atomic: Atomic
  ) {}

  async paymentChanged(orderId: string, outcome: "PAID" | "FAILED") {
    const order = await this.db.order.findUnique({
      where: { id: orderId },
      select: {
        orderNumber: true,
        whatsappConversation: {
          include: { contact: { include: { channel: true } } },
        },
      },
    });
    const conversation = order?.whatsappConversation;
    if (!order || !conversation) return;
    const { contact } = conversation;
    if (contact.optedOutAt || contact.channel.mode === "OFF") return;
    if (!isServiceWindowOpen(contact.lastInboundAt)) {
      console.log(
        JSON.stringify({
          event: "whatsapp.notice_outside_window",
          order: orderId,
          outcome,
        })
      );
      return;
    }
    await this.atomic(async (tx) => {
      // The chat leaves PAYMENT_PENDING only if it is still about this order.
      if (
        conversation.state === "PAYMENT_PENDING" &&
        conversation.orderId === orderId
      ) {
        const moved = await tx.whatsAppConversation.updateMany({
          where: { id: conversation.id, version: conversation.version },
          data: {
            state: "IDLE",
            version: { increment: 1 },
            lastActivityAt: new Date(),
          },
        });
        if (moved.count === 1)
          await tx.whatsAppConversationEvent.create({
            data: {
              conversationId: conversation.id,
              fromState: "PAYMENT_PENDING",
              toState: "IDLE",
              trigger: "payment:" + outcome.toLowerCase(),
              orderId,
            },
          });
      }
      await enqueue(
        tx,
        conversation.id,
        paymentNotice(outcome, order.orderNumber),
        contact.channel.mode
      );
    });
  }
}
