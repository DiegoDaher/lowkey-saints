import { createClient } from "@supabase/supabase-js";
import { cleanMedia } from "../_shared/storage/media.ts";
import { productStorage } from "../_shared/storage/adapter.ts";
import { db } from "../_shared/db.ts";
import { ShopService } from "../_shared/service.ts";
import { DeliverRestockNotificationsUseCase } from "../_shared/restock/application/DeliverRestockNotificationsUseCase.ts";
import { createResendMailer } from "../_shared/restock/infra/ResendMailer.ts";
import { hash } from "../_shared/domain.ts";
import { stripeGatewayFromEnv } from "../_shared/payments/infra/StripeGateway.ts";
import { createWhatsAppBot } from "../_shared/whatsapp/bot.ts";
const shop = new ShopService(db, stripeGatewayFromEnv());
const whatsapp = createWhatsAppBot({ db, shop, stripe: shop.stripe });
Deno.serve(async (req) => {
  const secret = Deno.env.get("JOB_SECRET");
  const provided = req.headers.get("authorization");
  if (
    req.method !== "POST" ||
    !secret ||
    !provided ||
    (await hash(provided)) !== (await hash("Bearer " + secret))
  )
    return new Response("Unauthorized", { status: 401 });
  try {
    const payload = await req.json().catch(() => ({}));
    if (payload.probe) {
      const result = await db.$transaction(
        (tx) =>
          tx.$queryRaw`SELECT 1 AS ok, ssl, version, cipher FROM pg_stat_ssl WHERE pid=pg_backend_pid()`
      );
      return Response.json({ transaction: result });
    }
    const expired = await shop.expire();
    await db.rateLimit.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    const apiKey = Deno.env.get("RESEND_API_KEY"),
      from = Deno.env.get("RESEND_FROM"),
      siteUrl = Deno.env.get("SITE_URL");
    const sent =
      apiKey && from && siteUrl?.startsWith("https://")
        ? await new DeliverRestockNotificationsUseCase(
            db,
            createResendMailer({ apiKey, from }),
            {
              siteUrl,
              apiUrl:
                (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "") +
                "/functions/v1/api",
            }
          ).execute()
        : null;
    let media = null;
    if (Deno.env.get("MEDIA_CLEANUP_ENABLED") === "true") {
      try {
        const storage = productStorage(
          createClient(
            Deno.env.get("SUPABASE_URL")!,
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
            { auth: { persistSession: false, autoRefreshToken: false } }
          )
        );
        media = await cleanMedia(db, storage);
      } catch {
        console.error("media.cleanup.failed");
      }
    }
    // Messages the webhook's background task did not finish, and the outbox.
    let chat = null;
    try {
      chat = await whatsapp.sweep();
    } catch {
      console.error("whatsapp.sweep.failed");
    }
    console.log(
      JSON.stringify({
        event: "jobs.completed",
        expired,
        media,
        sent,
        chat,
        mailConfigured: sent !== null,
      })
    );
    return Response.json({ expired, sent, media, chat });
  } catch (e) {
    console.error("jobs.failed", e instanceof Error ? e.name : "unknown");
    return Response.json({ error: "Job failed" }, { status: 500 });
  }
});
