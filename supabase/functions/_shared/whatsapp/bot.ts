import type { Prisma, PrismaClient } from "../generated/prisma/client.ts";
import type { ShopService } from "../service.ts";
import type { StripeGateway } from "../payments/infra/StripeGateway.ts";
import {
  createResendMailer,
  type Mailer,
} from "../restock/infra/ResendMailer.ts";
import { BotRouter } from "./application/BotRouter.ts";
import { createBotStore } from "./application/BotStore.ts";
import { DeliverOutboxUseCase } from "./application/DeliverOutboxUseCase.ts";
import { HandleInboundMessageUseCase } from "./application/HandleInboundMessageUseCase.ts";
import { ManageChannelsUseCase } from "./application/ManageChannelsUseCase.ts";
import { NotifyOrderPaymentUseCase } from "./application/NotifyOrderPaymentUseCase.ts";
import { OperatorInboxUseCase } from "./application/OperatorInboxUseCase.ts";
import { ReceiveWebhookUseCase } from "./application/ReceiveWebhookUseCase.ts";
import type { GatewayFactory } from "./infra/MessagingGateway.ts";
import { cloudGatewayFactory } from "./infra/WhatsAppCloudGateway.ts";

export type WhatsAppBotDeps = {
  db: PrismaClient;
  shop: ShopService;
  stripe: StripeGateway | null;
  gateways?: GatewayFactory;
  siteUrl?: string | null;
  supabaseUrl?: string | null;
  mailer?: Mailer | null;
  hasSecret?: (name: string) => boolean;
};

/** Composition root shared by the `whatsapp`, `api` and `jobs` functions. */
export function createWhatsAppBot(deps: WhatsAppBotDeps) {
  const env = (name: string) =>
    typeof Deno !== "undefined" ? Deno.env.get(name) : undefined;
  const gateways = deps.gateways ?? cloudGatewayFactory();
  const atomic = <T>(work: (tx: Prisma.TransactionClient) => Promise<T>) =>
    deps.shop.atomic(work);
  const supabaseUrl = (deps.supabaseUrl ?? env("SUPABASE_URL") ?? "").replace(
    /\/$/,
    ""
  );
  const siteUrl =
    deps.siteUrl !== undefined ? deps.siteUrl : (env("SITE_URL") ?? null);
  const store = createBotStore({
    db: deps.db,
    shop: deps.shop,
    stripe: deps.stripe,
    siteUrl,
    publicImageUrl: (path) =>
      `${supabaseUrl}/storage/v1/object/public/product-images/${path
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
  });
  const mailer =
    deps.mailer !== undefined
      ? deps.mailer
      : env("RESEND_API_KEY") && env("RESEND_FROM")
        ? createResendMailer({
            apiKey: env("RESEND_API_KEY")!,
            from: env("RESEND_FROM")!,
          })
        : null;
  const handler = new HandleInboundMessageUseCase(
    deps.db,
    atomic,
    new BotRouter(store),
    gateways,
    mailer
  );
  const outbox = new DeliverOutboxUseCase(deps.db, gateways);
  return {
    receive: new ReceiveWebhookUseCase(deps.db),
    /** Answers and sends: what the webhook runs in the background. */
    async process(conversationIds: string[]) {
      let processed = 0;
      for (const id of conversationIds) {
        processed += await handler.processConversation(id);
        await outbox.execute({ conversationId: id });
      }
      return processed;
    },
    /** Safety net run by `jobs`: stuck inbound messages, then the outbox. */
    async sweep(limit = 25) {
      const stuck = await deps.db.whatsAppMessage.findMany({
        where: {
          direction: "IN",
          status: "RECEIVED",
          OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: new Date() } }],
          // Fresh messages belong to the webhook's own background task.
          createdAt: { lte: new Date(Date.now() - 60_000) },
        },
        distinct: ["conversationId"],
        select: { conversationId: true },
        take: limit,
      });
      let processed = 0;
      for (const { conversationId } of stuck)
        processed += await handler.processConversation(conversationId);
      const delivery = await outbox.execute({ limit });
      return { processed, ...delivery };
    },
    channels: new ManageChannelsUseCase(deps.db, gateways, deps.hasSecret),
    inbox: new OperatorInboxUseCase(deps.db, atomic),
    notifier: new NotifyOrderPaymentUseCase(deps.db, atomic),
    outbox,
  };
}
export type WhatsAppBot = ReturnType<typeof createWhatsAppBot>;

/**
 * The store's public WhatsApp number: the default channel, or the legacy
 * WHATSAPP_PHONE secret while no channel exists.
 */
export async function publicWhatsAppPhone(
  db: PrismaClient,
  fallback: string | undefined = typeof Deno !== "undefined"
    ? Deno.env.get("WHATSAPP_PHONE")
    : undefined
): Promise<string | null> {
  const channel = await db.whatsAppChannel.findFirst({
    where: { isDefault: true, mode: { not: "OFF" } },
    select: { displayPhone: true },
  });
  const phone = (channel?.displayPhone ?? fallback ?? "").replace(
    /[+ ()-]/g,
    ""
  );
  return /^\d{8,15}$/.test(phone) ? phone : null;
}
