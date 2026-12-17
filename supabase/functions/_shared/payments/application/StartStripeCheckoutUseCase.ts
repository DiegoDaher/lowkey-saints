import type { PrismaClient } from "../../generated/prisma/client.ts";
import { AppError } from "../../AppError.ts";
import type { StripeGateway } from "../infra/StripeGateway.ts";

type CheckoutOrder = {
  id: string;
  orderNumber: number;
  status: string;
  clientEmail: string | null;
  expiresAt: Date;
  stripeCheckoutSessionId: string | null;
  items: {
    productName: string;
    size: string;
    color: string;
    quantity: number;
    price: { toString(): string };
  }[];
};

/** Stripe needs the session to stay open at least 30 minutes. */
const MIN_OPEN_MS = 31 * 60 * 1000;

/**
 * Opens (or, on a retried request, reopens) the Stripe Checkout of an order.
 * Same order, same parameters and same Idempotency-Key: Stripe returns the
 * original session, so a retry never creates a second one.
 */
export class StartStripeCheckoutUseCase {
  constructor(
    private readonly db: PrismaClient,
    private readonly stripe: StripeGateway,
    private readonly siteUrl: string
  ) {}

  async execute(order: CheckoutOrder): Promise<string> {
    if (order.status !== "PENDING_PAYMENT")
      throw new AppError(409, "Este pedido ya no está pendiente de pago");
    if (!order.clientEmail)
      throw new AppError(400, "El correo es obligatorio para pagar en línea");
    if (order.expiresAt.getTime() - Date.now() < MIN_OPEN_MS)
      throw new AppError(
        409,
        "El apartado está por vencer; crea un pedido nuevo"
      );
    const site = this.siteUrl.replace(/\/$/, "");
    const session = await this.stripe.createCheckoutSession({
      orderId: order.id,
      orderNumber: order.orderNumber,
      email: order.clientEmail,
      lines: order.items.map((i) => ({
        name: `${i.productName} · ${i.size} · ${i.color}`,
        unitAmountCents: Math.round(Number(i.price.toString()) * 100),
        quantity: i.quantity,
      })),
      expiresAt: Math.floor(order.expiresAt.getTime() / 1000),
      successUrl: `${site}/bolsa/confirmacion?pedido=${order.id}`,
      cancelUrl: `${site}/bolsa`,
      idempotencyKey: "checkout:" + order.id,
    });
    if (order.stripeCheckoutSessionId !== session.id)
      await this.db.order.updateMany({
        where: { id: order.id, stripeCheckoutSessionId: null },
        data: { stripeCheckoutSessionId: session.id },
      });
    return session.url;
  }
}
