import type { Prisma } from "../../generated/prisma/client.ts";
import type { OutboundMessage } from "../domain/OutboundMessage.ts";

type Tx = Prisma.TransactionClient;

/**
 * Writes replies in the caller's transaction (outbox pattern): the state change
 * and its messages commit together, and a crash before sending loses nothing.
 * In SHADOW mode they are stored as they would have been sent, and never sent.
 */
export async function enqueue(
  tx: Tx,
  conversationId: string,
  messages: OutboundMessage[],
  mode: "OFF" | "SHADOW" | "LIVE",
  operatorId: string | null = null
) {
  const now = Date.now();
  for (const [i, message] of messages.entries())
    await tx.whatsAppMessage.create({
      data: {
        conversationId,
        direction: "OUT",
        kind: message.kind,
        payload: message as unknown as Prisma.InputJsonValue,
        status: mode === "LIVE" ? "QUEUED" : "SKIPPED_SHADOW",
        // Keeps the order of a multi-message reply.
        sentAt: new Date(now + i),
        operatorId,
      },
    });
}
