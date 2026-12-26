import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import type { WebhookBatch } from "../domain/InboundMessage.ts";

/** Statuses only move forward: a late "delivered" never hides a "read". */
const rank = { SENT: 1, DELIVERED: 2, READ: 3, FAILED: 4 } as const;
const statusOf = {
  sent: "SENT",
  delivered: "DELIVERED",
  read: "READ",
  failed: "FAILED",
} as const;

export type ReceiveResult = {
  conversations: string[];
  stored: number;
  duplicates: number;
  ignored: number;
};

/**
 * Stores what Meta sent and nothing else, so the webhook can answer 200 fast.
 * The message id is unique: a redelivered webhook stores nothing twice.
 */
export class ReceiveWebhookUseCase {
  constructor(private readonly db: PrismaClient) {}

  async execute(batch: WebhookBatch): Promise<ReceiveResult> {
    const result: ReceiveResult = {
      conversations: [],
      stored: 0,
      duplicates: 0,
      ignored: 0,
    };
    const channels = new Map<string, { id: string } | null>();
    const channelOf = async (phoneNumberId: string) => {
      if (!channels.has(phoneNumberId))
        channels.set(
          phoneNumberId,
          await this.db.whatsAppChannel.findFirst({
            where: { phoneNumberId, mode: { not: "OFF" } },
            select: { id: true },
          })
        );
      return channels.get(phoneNumberId)!;
    };
    const touched = new Set<string>();
    for (const m of batch.messages) {
      const channel = await channelOf(m.phoneNumberId);
      if (!channel) {
        result.ignored++;
        continue;
      }
      if (
        await this.db.whatsAppMessage.findUnique({
          where: { wamid: m.wamid },
          select: { id: true },
        })
      ) {
        result.duplicates++;
        continue;
      }
      const contact = await this.db.whatsAppContact.upsert({
        where: { channelId_waId: { channelId: channel.id, waId: m.waId } },
        create: {
          channelId: channel.id,
          waId: m.waId,
          profileName: m.profileName,
          lastInboundAt: m.timestamp,
        },
        update: {
          ...(m.profileName ? { profileName: m.profileName } : {}),
        },
        select: { id: true, lastInboundAt: true },
      });
      if (!contact.lastInboundAt || contact.lastInboundAt < m.timestamp)
        await this.db.whatsAppContact.updateMany({
          where: {
            id: contact.id,
            OR: [
              { lastInboundAt: null },
              { lastInboundAt: { lt: m.timestamp } },
            ],
          },
          data: { lastInboundAt: m.timestamp },
        });
      const conversation = await this.db.whatsAppConversation.upsert({
        where: { contactId: contact.id },
        create: { contactId: contact.id },
        update: {},
        select: { id: true },
      });
      try {
        await this.db.whatsAppMessage.create({
          data: {
            wamid: m.wamid,
            conversationId: conversation.id,
            direction: "IN",
            kind: m.content.type,
            payload: m.content as unknown as Prisma.InputJsonValue,
            status: "RECEIVED",
            sentAt: m.timestamp,
          },
        });
        result.stored++;
        touched.add(conversation.id);
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2002"
        ) {
          result.duplicates++;
          continue;
        }
        throw e;
      }
    }
    for (const s of batch.statuses) {
      const status = statusOf[s.status];
      const lower = (Object.keys(rank) as (keyof typeof rank)[]).filter(
        (k) => rank[k] < rank[status]
      );
      await this.db.whatsAppMessage.updateMany({
        where: {
          wamid: s.wamid,
          direction: "OUT",
          status: { in: [...lower, "SENDING"] },
        },
        data: { status, ...(s.error ? { error: s.error } : {}) },
      });
    }
    result.conversations = [...touched];
    return result;
  }
}
