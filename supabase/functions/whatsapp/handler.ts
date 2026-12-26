import type { PrismaClient } from "../_shared/generated/prisma/client.ts";
import { AppError } from "../_shared/AppError.ts";
import { readLimitedBody } from "../_shared/request-body.ts";
import { ShopService } from "../_shared/service.ts";
import {
  stripeGatewayFromEnv,
  type StripeGateway,
} from "../_shared/payments/infra/StripeGateway.ts";
import { createWhatsAppBot } from "../_shared/whatsapp/bot.ts";
import { parseWebhook } from "../_shared/whatsapp/domain/InboundMessage.ts";
import type { GatewayFactory } from "../_shared/whatsapp/infra/MessagingGateway.ts";
import { verifyMetaSignature } from "../_shared/whatsapp/infra/verifyMetaSignature.ts";

declare const EdgeRuntime:
  { waitUntil(promise: Promise<unknown>): void } | undefined;

/** Meta batches up to ~1000 events; this keeps a generous margin. */
const BODY_LIMIT = 1024 * 1024;

/** Runs after the response on Supabase; awaited where there is no EdgeRuntime (tests, local). */
function background(work: Promise<unknown>) {
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil)
    EdgeRuntime.waitUntil(work);
  else return work;
}

/**
 * Single webhook for every number of the store. The number is identified by
 * `metadata.phone_number_id` and looked up in WhatsAppChannel, so adding or
 * switching numbers never changes this URL.
 */
export function createWhatsAppHandler(
  db: PrismaClient,
  options: { stripe?: StripeGateway | null; gateways?: GatewayFactory } = {}
) {
  const shop = new ShopService(db, options.stripe ?? stripeGatewayFromEnv());
  const bot = createWhatsAppBot({
    db,
    shop,
    stripe: shop.stripe,
    gateways: options.gateways,
  });
  const reply = (status: number, body: unknown) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  return async (req: Request) => {
    const url = new URL(req.url);
    if (req.method === "GET") {
      // Meta's subscription handshake.
      const expected = Deno.env.get("WHATSAPP_VERIFY_TOKEN");
      const challenge = url.searchParams.get("hub.challenge");
      if (
        expected &&
        url.searchParams.get("hub.mode") === "subscribe" &&
        url.searchParams.get("hub.verify_token") === expected &&
        challenge &&
        /^[\w-]{1,200}$/.test(challenge)
      )
        return new Response(challenge, {
          status: 200,
          headers: { "Content-Type": "text/plain" },
        });
      return reply(403, { error: "Verificación rechazada" });
    }
    if (req.method !== "POST")
      return reply(405, { error: "Método no permitido" });
    const secret = Deno.env.get("WHATSAPP_APP_SECRET");
    if (!secret) return reply(503, { error: "Webhook no configurado" });
    let raw: string;
    try {
      raw = new TextDecoder().decode(await readLimitedBody(req, BODY_LIMIT));
    } catch (e) {
      if (e instanceof AppError) return reply(e.status, { error: e.message });
      throw e;
    }
    if (
      !(await verifyMetaSignature(
        raw,
        req.headers.get("x-hub-signature-256"),
        secret
      ))
    )
      return reply(401, { error: "Firma no válida" });
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      return reply(400, { error: "JSON inválido" });
    }
    const batch = parseWebhook(payload);
    try {
      // Stored before answering: if this fails Meta retries the delivery.
      const result = await bot.receive.execute(batch);
      console.log(
        JSON.stringify({
          event: "whatsapp.webhook",
          stored: result.stored,
          duplicates: result.duplicates,
          ignored: result.ignored,
          statuses: batch.statuses.length,
        })
      );
      if (result.conversations.length)
        await background(
          bot.process(result.conversations).catch((e) =>
            console.error(
              JSON.stringify({
                event: "whatsapp.background_failed",
                error: e instanceof Error ? e.name : "unknown",
              })
            )
          )
        );
      return reply(200, { received: true });
    } catch (e) {
      console.error(
        JSON.stringify({
          event: "whatsapp.webhook_failed",
          error: e instanceof Error ? e.name : "unknown",
        })
      );
      return reply(500, { error: "No se pudo guardar el evento" });
    }
  };
}
