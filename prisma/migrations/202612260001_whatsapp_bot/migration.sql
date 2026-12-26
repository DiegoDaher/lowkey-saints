-- WhatsApp Cloud API bot. Phone numbers are rows (WhatsAppChannel) so the store
-- can switch or add numbers from the admin without a deploy; tokens stay in
-- Edge secrets and a row only names the secret that holds its token.
CREATE TYPE "WhatsAppBotMode" AS ENUM ('OFF', 'SHADOW', 'LIVE');
CREATE TYPE "WhatsAppConversationState" AS ENUM ('IDLE', 'BROWSING', 'VARIANT_SELECT', 'CART', 'AWAITING_DETAILS', 'PAYMENT_PENDING', 'HANDOFF');
CREATE TYPE "WhatsAppDirection" AS ENUM ('IN', 'OUT');
CREATE TYPE "WhatsAppMessageStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SKIPPED_SHADOW');
ALTER TYPE "OrderHistorySource" ADD VALUE 'WHATSAPP_BOT';

CREATE TABLE "WhatsAppChannel" (
  "id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "phoneNumberId" TEXT NOT NULL,
  "wabaId" TEXT,
  "displayPhone" TEXT NOT NULL,
  "verifiedName" TEXT,
  "graphApiVersion" TEXT NOT NULL DEFAULT 'v23.0',
  "accessTokenSecret" TEXT NOT NULL DEFAULT 'WHATSAPP_ACCESS_TOKEN',
  "mode" "WhatsAppBotMode" NOT NULL DEFAULT 'SHADOW',
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "settings" JSONB NOT NULL DEFAULT '{}',
  "version" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppChannel_pkey" PRIMARY KEY ("id"),
  -- Only names of WHATSAPP_ACCESS_TOKEN* secrets: a row must never point the
  -- Graph API client at another secret (Stripe, database, ...).
  CONSTRAINT "WhatsAppChannel_accessTokenSecret_check" CHECK ("accessTokenSecret" ~ '^WHATSAPP_ACCESS_TOKEN(_[A-Z0-9]{1,32})?$'),
  CONSTRAINT "WhatsAppChannel_phoneNumberId_check" CHECK ("phoneNumberId" ~ '^[0-9]{5,30}$'),
  CONSTRAINT "WhatsAppChannel_displayPhone_check" CHECK ("displayPhone" ~ '^[0-9]{8,15}$')
);
CREATE UNIQUE INDEX "WhatsAppChannel_phoneNumberId_key" ON "WhatsAppChannel"("phoneNumberId");
-- At most one public number for the store.
CREATE UNIQUE INDEX "WhatsAppChannel_single_default" ON "WhatsAppChannel"("isDefault") WHERE "isDefault";

CREATE TABLE "WhatsAppContact" (
  "id" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "waId" TEXT NOT NULL,
  "profileName" TEXT,
  "optInAt" TIMESTAMP(3),
  "optedOutAt" TIMESTAMP(3),
  "lastInboundAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppContact_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WhatsAppContact_channelId_waId_key" ON "WhatsAppContact"("channelId", "waId");
ALTER TABLE "WhatsAppContact" ADD CONSTRAINT "WhatsAppContact_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "WhatsAppChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "WhatsAppConversation" (
  "id" TEXT NOT NULL,
  "contactId" TEXT NOT NULL,
  "state" "WhatsAppConversationState" NOT NULL DEFAULT 'IDLE',
  "context" JSONB NOT NULL DEFAULT '{}',
  "orderId" TEXT,
  "handoffAt" TIMESTAMP(3),
  "handoffReason" TEXT,
  "version" INTEGER NOT NULL DEFAULT 0,
  "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppConversation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WhatsAppConversation_contactId_key" ON "WhatsAppConversation"("contactId");
CREATE INDEX "WhatsAppConversation_state_lastActivityAt_idx" ON "WhatsAppConversation"("state", "lastActivityAt");
CREATE INDEX "WhatsAppConversation_lastActivityAt_idx" ON "WhatsAppConversation"("lastActivityAt");
ALTER TABLE "WhatsAppConversation" ADD CONSTRAINT "WhatsAppConversation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "WhatsAppContact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "WhatsAppMessage" (
  "id" TEXT NOT NULL,
  "wamid" TEXT,
  "conversationId" TEXT NOT NULL,
  "direction" "WhatsAppDirection" NOT NULL,
  "kind" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "WhatsAppMessageStatus" NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "error" TEXT,
  "sentAt" TIMESTAMP(3) NOT NULL,
  "nextAttemptAt" TIMESTAMP(3),
  "operatorId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppMessage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WhatsAppMessage_wamid_key" ON "WhatsAppMessage"("wamid");
CREATE INDEX "WhatsAppMessage_conversationId_sentAt_idx" ON "WhatsAppMessage"("conversationId", "sentAt");
CREATE INDEX "WhatsAppMessage_direction_status_nextAttemptAt_idx" ON "WhatsAppMessage"("direction", "status", "nextAttemptAt");
ALTER TABLE "WhatsAppMessage" ADD CONSTRAINT "WhatsAppMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WhatsAppConversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "WhatsAppConversationEvent" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "fromState" "WhatsAppConversationState" NOT NULL,
  "toState" "WhatsAppConversationState" NOT NULL,
  "trigger" TEXT NOT NULL,
  "messageId" TEXT,
  "orderId" TEXT,
  "actorId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WhatsAppConversationEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "WhatsAppConversationEvent_conversationId_createdAt_idx" ON "WhatsAppConversationEvent"("conversationId", "createdAt");
ALTER TABLE "WhatsAppConversationEvent" ADD CONSTRAINT "WhatsAppConversationEvent_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WhatsAppConversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Order" ADD COLUMN "whatsappConversationId" TEXT;
ALTER TABLE "Order" ADD CONSTRAINT "Order_whatsappConversationId_fkey" FOREIGN KEY ("whatsappConversationId") REFERENCES "WhatsAppConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RLS remains backend-only. End-user permissions are enforced by the Edge API.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['WhatsAppChannel', 'WhatsAppContact', 'WhatsAppConversation', 'WhatsAppMessage', 'WhatsAppConversationEvent'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated', t); END IF;
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO lowkey_api', t);
    EXECUTE format('CREATE POLICY backend_only ON %I TO lowkey_api USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
