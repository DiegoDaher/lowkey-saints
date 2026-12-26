import type { PrismaClient } from "../../generated/prisma/client.ts";
import type { OutboundMessage } from "../domain/OutboundMessage.ts";
import { isRetryable } from "../infra/WhatsAppCloudGateway.ts";
import type { GatewayFactory } from "../infra/MessagingGateway.ts";

const LEASE_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export type DeliveryResult = { sent: number; failed: number; retrying: number };

/**
 * Sends queued replies in order, one conversation at a time. A temporary
 * failure stops that conversation so a later message never overtakes it.
 */
export class DeliverOutboxUseCase {
  constructor(
    private readonly db: PrismaClient,
    private readonly gateways: GatewayFactory
  ) {}

  async execute(
    options: { conversationId?: string; limit?: number } = {},
    now = () => new Date()
  ): Promise<DeliveryResult> {
    const result: DeliveryResult = { sent: 0, failed: 0, retrying: 0 };
    const pending = {
      direction: "OUT" as const,
      OR: [
        {
          status: "QUEUED" as const,
          OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now() } }],
        },
        // A sender that died mid-request: its lease has passed.
        { status: "SENDING" as const, nextAttemptAt: { lte: now() } },
      ],
    };
    const conversations = options.conversationId
      ? [options.conversationId]
      : (
          await this.db.whatsAppMessage.findMany({
            where: pending,
            distinct: ["conversationId"],
            select: { conversationId: true },
            take: options.limit ?? 25,
          })
        ).map((m) => m.conversationId);
    for (const conversationId of conversations) {
      const conversation = await this.db.whatsAppConversation.findUnique({
        where: { id: conversationId },
        include: { contact: { include: { channel: true } } },
      });
      if (!conversation) continue;
      const { contact } = conversation;
      const messages = await this.db.whatsAppMessage.findMany({
        where: {
          conversationId,
          direction: "OUT",
          status: { in: ["QUEUED", "SENDING"] },
        },
        orderBy: [{ sentAt: "asc" }, { createdAt: "asc" }],
        take: 20,
      });
      for (const message of messages) {
        if (message.nextAttemptAt && message.nextAttemptAt > now()) break;
        const claimed = await this.db.whatsAppMessage.updateMany({
          where: {
            id: message.id,
            status: message.status,
            nextAttemptAt: message.nextAttemptAt,
          },
          data: {
            status: "SENDING",
            attempts: { increment: 1 },
            nextAttemptAt: new Date(now().getTime() + LEASE_MS),
          },
        });
        if (claimed.count !== 1) break;
        // A number switched to SHADOW or OFF after the reply was queued.
        if (contact.channel.mode !== "LIVE") {
          await this.db.whatsAppMessage.update({
            where: { id: message.id },
            data: { status: "SKIPPED_SHADOW", nextAttemptAt: null },
          });
          continue;
        }
        try {
          const wamid = await this.gateways(contact.channel).send(
            contact.waId,
            message.payload as unknown as OutboundMessage
          );
          await this.db.whatsAppMessage.update({
            where: { id: message.id },
            data: { status: "SENT", wamid, nextAttemptAt: null, error: null },
          });
          result.sent++;
        } catch (e) {
          const attempts = message.attempts + 1;
          const retry = isRetryable(e) && attempts < MAX_ATTEMPTS;
          await this.db.whatsAppMessage.update({
            where: { id: message.id },
            data: {
              status: retry ? "QUEUED" : "FAILED",
              error: (e instanceof Error ? e.message : "Error").slice(0, 300),
              nextAttemptAt: retry
                ? new Date(now().getTime() + 30_000 * 2 ** attempts)
                : null,
            },
          });
          console.warn(
            JSON.stringify({
              event: "whatsapp.send_failed",
              message: message.id,
              attempts,
              retry,
            })
          );
          if (retry) {
            result.retrying++;
            break;
          }
          result.failed++;
        }
      }
    }
    return result;
  }
}
