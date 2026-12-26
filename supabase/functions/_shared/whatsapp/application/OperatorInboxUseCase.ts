import type { Prisma, PrismaClient } from "../../generated/prisma/client.ts";
import { AppError } from "../../AppError.ts";
import { emptyContext } from "../domain/ConversationContext.ts";
import { isServiceWindowOpen } from "../domain/ConversationPolicy.ts";
import type { InboundContent } from "../domain/InboundMessage.ts";
import {
  previewText,
  text,
  type OutboundMessage,
} from "../domain/OutboundMessage.ts";
import type {
  AdminConversationDetail,
  AdminConversationMessage,
  AdminConversationSummary,
} from "../contracts.ts";
import { enqueue } from "./outbox.ts";

const PAGE = 20;

type Atomic = <T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>
) => Promise<T>;

const include = {
  contact: { include: { channel: { select: { label: true, mode: true } } } },
  messages: { orderBy: { sentAt: "desc" as const }, take: 1 },
};
type Row = Prisma.WhatsAppConversationGetPayload<{ include: typeof include }>;

function messageText(direction: string, payload: unknown): string {
  if (direction === "OUT") return previewText(payload as OutboundMessage);
  const content = payload as InboundContent;
  switch (content?.type) {
    case "text":
      return content.text;
    case "reply":
      return "▸ " + content.title;
    case "media":
      return (
        `[${content.mediaType}]` +
        (content.caption ? " " + content.caption : "")
      );
    default:
      return `[${(content as { mediaType?: string })?.mediaType ?? "mensaje"}]`;
  }
}

/**
 * Human side of the bot: the team reads handed-off chats, answers inside the
 * 24 h window and gives the chat back to the bot. With Cloud API the phone
 * app cannot answer these chats, so this is where people reply.
 */
export class OperatorInboxUseCase {
  constructor(
    private readonly db: PrismaClient,
    private readonly atomic: Atomic
  ) {}

  private summary(c: Row, now: Date): AdminConversationSummary {
    const last = c.messages[0];
    return {
      id: c.id,
      waId: c.contact.waId,
      profileName: c.contact.profileName,
      channelLabel: c.contact.channel.label,
      state: c.state,
      handoffReason: c.handoffReason,
      handoffAt: c.handoffAt?.toISOString() ?? null,
      lastActivityAt: c.lastActivityAt.toISOString(),
      windowOpen: isServiceWindowOpen(c.contact.lastInboundAt, now),
      optedOut: !!c.contact.optedOutAt,
      lastMessage: last
        ? messageText(last.direction, last.payload).slice(0, 140)
        : null,
      version: c.version,
    };
  }

  async list(query: { filter: "handoff" | "all"; page: number; q?: string }) {
    const where: Prisma.WhatsAppConversationWhereInput = {
      ...(query.filter === "handoff" ? { state: "HANDOFF" } : {}),
      ...(query.q
        ? {
            contact: {
              OR: [
                { waId: { contains: query.q.replace(/\D/g, "") || query.q } },
                { profileName: { contains: query.q, mode: "insensitive" } },
              ],
            },
          }
        : {}),
    };
    const [rows, total, handoffs] = await Promise.all([
      this.db.whatsAppConversation.findMany({
        where,
        include,
        orderBy: [{ lastActivityAt: "desc" }, { id: "asc" }],
        skip: (query.page - 1) * PAGE,
        take: PAGE,
      }),
      this.db.whatsAppConversation.count({ where }),
      this.db.whatsAppConversation.count({ where: { state: "HANDOFF" } }),
    ]);
    const now = new Date();
    return {
      items: rows.map((r) => this.summary(r, now)),
      total,
      page: query.page,
      pages: Math.max(1, Math.ceil(total / PAGE)),
      handoffs,
    };
  }

  async detail(id: string): Promise<AdminConversationDetail> {
    const c = await this.db.whatsAppConversation.findUnique({
      where: { id },
      include,
    });
    if (!c) throw new AppError(404, "Conversación no encontrada");
    const messages = await this.db.whatsAppMessage.findMany({
      where: { conversationId: id },
      orderBy: { sentAt: "desc" },
      take: 100,
    });
    return {
      ...this.summary(c, new Date()),
      orderId: c.orderId,
      messages: messages.reverse().map((m): AdminConversationMessage => ({
        id: m.id,
        direction: m.direction,
        kind: m.kind,
        text: messageText(m.direction, m.payload),
        status: m.status,
        error: m.error,
        sentAt: m.sentAt.toISOString(),
        fromOperator: !!m.operatorId,
      })),
    };
  }

  /** Answering takes the chat over: the bot stays quiet until it is released. */
  async reply(id: string, body: string, version: number, operatorId: string) {
    await this.atomic(async (tx) => {
      const c = await tx.whatsAppConversation.findUnique({
        where: { id },
        include: { contact: { include: { channel: true } } },
      });
      if (!c) throw new AppError(404, "Conversación no encontrada");
      if (c.contact.optedOutAt)
        throw new AppError(409, "El cliente pidió no recibir mensajes");
      if (!isServiceWindowOpen(c.contact.lastInboundAt))
        throw new AppError(
          409,
          "Pasaron más de 24 horas desde su último mensaje; WhatsApp solo permite plantillas aprobadas"
        );
      if (c.contact.channel.mode === "OFF")
        throw new AppError(409, "Este número está apagado");
      await this.move(tx, c, version, "HANDOFF", "operator:reply", operatorId, {
        handoffReason: c.handoffReason ?? "Atendido por el equipo",
      });
      await enqueue(tx, id, [text(body)], c.contact.channel.mode, operatorId);
    });
    return this.detail(id);
  }

  async takeOver(id: string, version: number, operatorId: string) {
    await this.atomic(async (tx) => {
      const c = await tx.whatsAppConversation.findUnique({ where: { id } });
      if (!c) throw new AppError(404, "Conversación no encontrada");
      await this.move(
        tx,
        c,
        version,
        "HANDOFF",
        "operator:take-over",
        operatorId,
        {
          handoffReason: "Atendido por el equipo",
        }
      );
    });
    return this.detail(id);
  }

  /** Gives the chat back to the bot with a fresh menu state. */
  async release(id: string, version: number, operatorId: string) {
    await this.atomic(async (tx) => {
      const c = await tx.whatsAppConversation.findUnique({ where: { id } });
      if (!c) throw new AppError(404, "Conversación no encontrada");
      if (c.state !== "HANDOFF")
        throw new AppError(409, "La conversación ya está con el asistente");
      await this.move(tx, c, version, "IDLE", "operator:release", operatorId, {
        context: emptyContext() as unknown as Prisma.InputJsonValue,
      });
    });
    return this.detail(id);
  }

  private async move(
    tx: Prisma.TransactionClient,
    c: { id: string; state: Row["state"]; handoffAt: Date | null },
    version: number,
    to: "HANDOFF" | "IDLE",
    trigger: string,
    operatorId: string,
    extra: Prisma.WhatsAppConversationUpdateManyMutationInput
  ) {
    const now = new Date();
    const changed = await tx.whatsAppConversation.updateMany({
      where: { id: c.id, version },
      data: {
        state: to,
        version: { increment: 1 },
        lastActivityAt: now,
        ...(to === "HANDOFF"
          ? { handoffAt: c.state === "HANDOFF" ? c.handoffAt : now }
          : { handoffAt: null, handoffReason: null }),
        ...extra,
      },
    });
    if (changed.count !== 1)
      throw new AppError(
        409,
        "La conversación cambió; recarga para ver lo nuevo"
      );
    await tx.whatsAppConversationEvent.create({
      data: {
        conversationId: c.id,
        fromState: c.state,
        toState: to,
        trigger,
        actorId: operatorId,
      },
    });
  }
}
