-- Stripe Checkout (card + SPEI). Existing orders were all WhatsApp orders.
CREATE TYPE "PaymentMethod" AS ENUM ('WHATSAPP', 'STRIPE');
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'AWAITING_TRANSFER', 'PAID', 'FAILED', 'PAID_AFTER_EXPIRY');
ALTER TYPE "OrderHistorySource" ADD VALUE 'PAYMENT';

ALTER TABLE "Order"
  ADD COLUMN "clientEmail" TEXT,
  ADD COLUMN "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'WHATSAPP',
  ADD COLUMN "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
  ADD COLUMN "paidAt" TIMESTAMP(3),
  ADD COLUMN "stripeCheckoutSessionId" TEXT,
  ADD COLUMN "stripePaymentIntentId" TEXT,
  ADD COLUMN "paymentInstructionsUrl" TEXT;

CREATE UNIQUE INDEX "Order_stripeCheckoutSessionId_key" ON "Order"("stripeCheckoutSessionId");
CREATE UNIQUE INDEX "Order_stripePaymentIntentId_key" ON "Order"("stripePaymentIntentId");

CREATE TABLE "ProcessedStripeEvent" (
  "id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProcessedStripeEvent_pkey" PRIMARY KEY ("id")
);
-- RLS remains backend-only. End-user permissions are enforced by the Edge API.
ALTER TABLE "ProcessedStripeEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProcessedStripeEvent" FORCE ROW LEVEL SECURITY;
REVOKE ALL ON "ProcessedStripeEvent" FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "ProcessedStripeEvent" FROM anon; END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "ProcessedStripeEvent" FROM authenticated; END IF;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON "ProcessedStripeEvent" TO lowkey_api;
CREATE POLICY backend_only ON "ProcessedStripeEvent" TO lowkey_api USING (true) WITH CHECK (true);
