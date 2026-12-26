import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import type { Mailer } from "../../restock/infra/ResendMailer.ts";
import { readSettings } from "../domain/ChannelSettings.ts";
import { readContext } from "../domain/ConversationContext.ts";
import type { InboundContent } from "../domain/InboundMessage.ts";
import type { GatewayFactory } from "../infra/MessagingGateway.ts";
import type { BotDecision, BotRouter } from "./BotRouter.ts";
import { enqueue } from "./outbox.ts";

/** A claimed message is retried by `jobs` once this lease passes. */
const LEASE_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 3;
/** Messages per conversation and minute the bot answers; the rest are only stored. */
const BURST_LIMIT = 20;

type Atomic = <T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>
) => Promise<T>;

/**
 * Processes a conversation's received messages one by one, oldest first. Each
 * message is claimed with a lease, so the webhook's background task and the
 * `jobs` safety net never answer the same message twice.
 */
export class HandleInboundMessageUseCase {
  constructor(
    private readonly db: PrismaClient,
    private readonly atomic: Atomic,
    private readonly router: BotRouter,
    private readonly gateways: GatewayFactory,
    private readonly mailer: Mailer | null = null
  ) {}

  async processConversation(conversationId: string, now = () => new Date()) {
    let processed = 0;
    for (let guard = 0; guard < 50; guard++) {
      const next = await this.db.whatsAppMessage.findFirst({
        where: { conversationId, direction: "IN", status: "RECEIVED" },
        orderBy: [{ sentAt: "asc" }, { createdAt: "asc" }],
        select: { id: true, nextAttemptAt: true, attempts: true },
      });
      // Nothing left, or an earlier message is leased or waiting to retry.
      if (!next || (next.nextAttemptAt && next.nextAttemptAt > now())) break;
      const claimed = await this.db.whatsAppMessage.updateMany({
        where: {
          id: next.id,
          status: "RECEIVED",
          nextAttemptAt: next.nextAttemptAt,
        },
        data: {
          nextAttemptAt: new Date(now().getTime() + LEASE_MS),
          attempts: { increment: 1 },
        },
      });
      if (claimed.count !== 1) break;
      try {
        await this.processMessage(next.id, now());
        processed++;
      } catch (e) {
        const attempts = next.attempts + 1;
        console.error(
          JSON.stringify({
            event: "whatsapp.process_failed",
            message: next.id,
            attempts,
            error:
              e instanceof Error
                ? e.name + ": " + e.message.slice(0, 200)
                : "unknown",
          })
        );
        await this.db.whatsAppMessage.update({
          where: { id: next.id },
          data:
            attempts >= MAX_ATTEMPTS
              ? { status: "FAILED", error: errorText(e), nextAttemptAt: null }
              : {
                  error: errorText(e),
                  nextAttemptAt: new Date(now().getTime() + 60_000 * attempts),
                },
        });
        // A permanently failed message must not block the ones after it.
        if (attempts < MAX_ATTEMPTS) break;
      }
    }
    return processed;
  }

  private async processMessage(messageId: string, now: Date) {
    const message = await this.db.whatsAppMessage.findUniqueOrThrow({
      where: { id: messageId },
      include: {
        conversation: {
          include: { contact: { include: { channel: true } } },
        },
      },
    });
    const conversation = message.conversation;
    const contact = conversation.contact;
    const channel = contact.channel;
    const settings = readSettings(channel.settings);
    const recent = await this.db.whatsAppMessage.count({
      where: {
        conversationId: conversation.id,
        direction: "IN",
        sentAt: { gt: new Date(now.getTime() - 60_000) },
      },
    });
    const lastOperatorReply = await this.db.whatsAppMessage.findFirst({
      where: {
        conversationId: conversation.id,
        direction: "OUT",
        operatorId: { not: null },
      },
      orderBy: { sentAt: "desc" },
      select: { sentAt: true },
    });
    const decision: BotDecision =
      channel.mode === "OFF" || recent > BURST_LIMIT
        ? {
            state: conversation.state,
            context: readContext(conversation.context),
            messages: [],
            trigger: channel.mode === "OFF" ? "channel:off" : "burst:stored",
          }
        : await this.router.decide({
            conversationId: conversation.id,
            state: conversation.state,
            context: readContext(conversation.context),
            lastActivityAt: conversation.lastActivityAt,
            handoffAt: conversation.handoffAt,
            lastOperatorReplyAt: lastOperatorReply?.sentAt ?? null,
            contact: {
              waId: contact.waId,
              profileName: contact.profileName,
              optInAt: contact.optInAt,
              optedOutAt: contact.optedOutAt,
            },
            settings,
            content: message.payload as unknown as InboundContent,
            now,
          });
    const enteringHandoff =
      decision.state === "HANDOFF" && conversation.state !== "HANDOFF";
    const committed = await this.atomic(async (tx) => {
      const changed = await tx.whatsAppConversation.updateMany({
        where: { id: conversation.id, version: conversation.version },
        data: {
          state: decision.state,
          context: decision.context as unknown as Prisma.InputJsonValue,
          version: { increment: 1 },
          lastActivityAt: now,
          ...(decision.orderId ? { orderId: decision.orderId } : {}),
          ...(enteringHandoff
            ? { handoffAt: now, handoffReason: decision.handoffReason ?? null }
            : {}),
          ...(decision.state !== "HANDOFF"
            ? { handoffAt: null, handoffReason: null }
            : {}),
        },
      });
      // Someone else (an operator, another worker) changed it: start over.
      if (changed.count !== 1) return false;
      if (decision.contact)
        await tx.whatsAppContact.update({
          where: { id: contact.id },
          data: decision.contact,
        });
      await tx.whatsAppConversationEvent.create({
        data: {
          conversationId: conversation.id,
          fromState: conversation.state,
          toState: decision.state,
          trigger: decision.trigger.slice(0, 60),
          messageId: message.id,
          orderId: decision.orderId ?? null,
        },
      });
      await enqueue(tx, conversation.id, decision.messages, channel.mode);
      await tx.whatsAppMessage.update({
        where: { id: message.id },
        data: { status: "PROCESSED", nextAttemptAt: null, error: null },
      });
      return true;
    });
    if (!committed) throw new Error("Conversation changed while processing");
    if (channel.mode === "LIVE" && message.wamid)
      await this.markRead(channel, message.wamid);
    if (enteringHandoff)
      await this.notifyTeam(settings.handoffEmail, {
        waId: contact.waId,
        name: contact.profileName,
        reason: decision.handoffReason ?? decision.trigger,
        key: "wa-handoff:" + message.id,
      });
  }

  private async markRead(
    channel: Parameters<GatewayFactory>[0],
    wamid: string
  ) {
    try {
      await this.gateways(channel).markRead(wamid);
    } catch {
      // Read receipts are cosmetic.
    }
  }

  private async notifyTeam(
    to: string | undefined,
    info: { waId: string; name: string | null; reason: string; key: string }
  ) {
    if (!to || !this.mailer) return;
    const subject = `WhatsApp: ${info.name ?? info.waId} necesita atención`;
    const body = `${info.reason}\nCliente: ${info.name ?? "sin nombre"} (+${info.waId})\nResponde desde Administración → WhatsApp.`;
    try {
      await this.mailer.send({
        to,
        subject,
        text: body,
        html: `<p>${escapeHtml(info.reason)}</p><p>Cliente: ${escapeHtml(
          info.name ?? "sin nombre"
        )} (+${escapeHtml(info.waId)})</p><p>Responde desde Administración → WhatsApp.</p>`,
        headers: {},
        // A retried message never mails the team twice.
        idempotencyKey: info.key,
      });
    } catch {
      console.warn(JSON.stringify({ event: "whatsapp.handoff_mail_failed" }));
    }
  }
}

function errorText(e: unknown) {
  return (e instanceof Error ? e.message : "Error desconocido").slice(0, 300);
}

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!
  );
}
