import { attachMedia, detachMedia } from "./storage/media.ts";
import { CreateOrderUseCase } from "./orders/application/CreateOrderUseCase.ts";
import { SubscribeToRestockUseCase } from "./restock/application/SubscribeToRestockUseCase.ts";
import { NotifyBackInStockUseCase } from "./restock/application/NotifyBackInStockUseCase.ts";
import { RetryRestockNotificationUseCase } from "./restock/application/RetryRestockNotificationUseCase.ts";
import type { StripeGateway } from "./payments/infra/StripeGateway.ts";
import { Prisma, PrismaClient } from "./generated/prisma/client.ts";
import { AppError, requireTransition } from "./domain.ts";
import type {
  CreateOrderInput,
  InitialVariant,
  ProductInput,
} from "./contracts.ts";
type Tx = Prisma.TransactionClient;
export const productInclude = {
  images: { orderBy: { position: "asc" as const } },
  categories: { include: { category: true } },
  measurements: true,
  variants: { orderBy: { sku: "asc" as const } },
};
export class ShopService {
  constructor(
    public db: PrismaClient,
    public stripe: StripeGateway | null = null
  ) {}
  async atomic<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.db.$transaction(work, {
          isolationLevel: "Serializable",
          timeout: 15000,
        });
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2034" &&
          attempt < 3
        )
          continue;
        throw e;
      }
    }
  }
  async createOrder(input: CreateOrderInput) {
    return new CreateOrderUseCase(this.db, (work) => this.atomic(work)).execute(
      input
    );
  }
  async enqueue(tx: Tx, variantId: string) {
    await new NotifyBackInStockUseCase().execute(tx, [variantId]);
  }
  /** Variants of a product that are sellable again after unarchiving. */
  private async enqueueAvailable(
    tx: Tx,
    where: Prisma.ProductVariantWhereInput
  ) {
    const variants = await tx.productVariant.findMany({
      where: {
        ...where,
        isArchived: false,
        stock: { gt: 0 },
        product: { isArchived: false },
      },
      select: { id: true },
    });
    await new NotifyBackInStockUseCase().execute(
      tx,
      variants.map((v) => v.id)
    );
  }
  async setProductArchived(id: string, version: number, isArchived: boolean) {
    return this.atomic(async (tx) => {
      const before = await tx.product.findUnique({
        where: { id },
        select: { isArchived: true },
      });
      const result = await tx.product.updateMany({
        where: { id, version },
        data: { isArchived, version: { increment: 1 } },
      });
      if (!before || !result.count)
        throw new AppError(409, "El producto cambió; recarga la vista");
      if (before.isArchived && !isArchived)
        await this.enqueueAvailable(tx, { productId: id });
    });
  }
  async updateVariant(
    id: string,
    version: number,
    fields: Prisma.ProductVariantUpdateManyMutationInput
  ) {
    return this.atomic(async (tx) => {
      const before = await tx.productVariant.findUnique({
        where: { id },
        select: { isArchived: true, color: true, productId: true },
      });
      const result = await tx.productVariant.updateMany({
        where: { id, version },
        data: { ...fields, version: { increment: 1 } },
      });
      if (!before || !result.count)
        throw new AppError(409, "La variante cambió");
      // Keep photos tagged with a renamed color, unless another variant
      // still uses the old name.
      if (typeof fields.color === "string" && fields.color !== before.color) {
        const stillUsed = await tx.productVariant.count({
          where: { productId: before.productId, color: before.color },
        });
        if (!stillUsed)
          await tx.productImage.updateMany({
            where: { productId: before.productId, color: before.color },
            data: { color: fields.color },
          });
      }
      if (before.isArchived && fields.isArchived === false)
        await this.enqueueAvailable(tx, { id });
    });
  }
  restockRetries() {
    return new RetryRestockNotificationUseCase(this.db);
  }
  async transition(
    orderId: string,
    status: "CONFIRMED" | "SHIPPED" | "CANCELLED",
    expiredOnly = false,
    actorId: string | null = null
  ) {
    const order = await this.atomic((tx) =>
      this.applyTransition(tx, orderId, status, {
        source: expiredOnly ? "EXPIRATION" : "MANUAL",
        actorId: expiredOnly ? null : actorId,
        expiredOnly,
      })
    );
    if (status === "CANCELLED") await this.releaseStripePayment(order);
    return order;
  }
  /**
   * Moves an order inside the caller's transaction. Source PAYMENT (Stripe's
   * webhook) may confirm after `expiresAt`: the money arrived while the order
   * was still reserved, so only the expiration job racing it is refused.
   */
  async applyTransition(
    tx: Tx,
    orderId: string,
    status: "CONFIRMED" | "SHIPPED" | "CANCELLED",
    opts: {
      source: "MANUAL" | "EXPIRATION" | "PAYMENT";
      actorId?: string | null;
      expiredOnly?: boolean;
    }
  ) {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) throw new AppError(404, "Pedido no encontrado");
    const now = new Date();
    if (
      opts.expiredOnly &&
      (order.status !== "PENDING_PAYMENT" || order.expiresAt > now)
    )
      throw new AppError(409, "El pedido ya no es una reserva vencida");
    if (order.status === status) return order;
    if (
      opts.source === "MANUAL" &&
      status === "CONFIRMED" &&
      order.paymentMethod === "STRIPE"
    )
      throw new AppError(
        409,
        "Este pedido se confirma solo cuando Stripe recibe el pago"
      );
    const allowExpired = opts.source === "PAYMENT";
    requireTransition(order.status, status, order.expiresAt, now, allowExpired);
    const changed = await tx.order.updateMany({
      where: {
        id: orderId,
        status: order.status,
        ...(status === "CONFIRMED" && !allowExpired
          ? { expiresAt: { gt: now } }
          : {}),
      },
      data: { status },
    });
    if (!changed.count)
      throw new AppError(409, "El pedido cambió; actualiza la vista");
    await tx.orderStatusHistory.create({
      data: {
        orderId,
        fromStatus: order.status,
        toStatus: status,
        createdAt: now,
        source: opts.source,
        actorId: opts.source === "MANUAL" ? (opts.actorId ?? null) : null,
      },
    });
    if (status === "CANCELLED")
      for (const item of [...order.items].sort((a, b) =>
        a.variantId.localeCompare(b.variantId)
      )) {
        const v = await tx.productVariant.update({
          where: { id: item.variantId },
          data: {
            stock: { increment: item.quantity },
            version: { increment: 1 },
          },
        });
        if (v.stock === item.quantity) await this.enqueue(tx, v.id);
      }
    return tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true },
    });
  }
  /**
   * After cancelling a Stripe order, stop Stripe from taking money for it:
   * expire the open Checkout and cancel a SPEI PaymentIntent waiting for
   * funds. Best effort; a payment that still lands becomes PAID_AFTER_EXPIRY.
   */
  private async releaseStripePayment(order: {
    id: string;
    paymentMethod: string;
    paymentStatus: string;
    stripeCheckoutSessionId: string | null;
    stripePaymentIntentId: string | null;
  }) {
    if (
      !this.stripe ||
      order.paymentMethod !== "STRIPE" ||
      order.paymentStatus === "PAID"
    )
      return;
    const stripe = this.stripe;
    await Promise.all(
      [
        order.stripeCheckoutSessionId &&
          stripe.expireCheckoutSession(order.stripeCheckoutSessionId),
        order.stripePaymentIntentId &&
          stripe.cancelPaymentIntent(order.stripePaymentIntentId),
      ].map((p) =>
        Promise.resolve(p).catch(() => {
          console.warn(
            JSON.stringify({ event: "stripe.release_failed", order: order.id })
          );
        })
      )
    );
  }
  async expire() {
    const rows = await this.db.order.findMany({
      where: { status: "PENDING_PAYMENT", expiresAt: { lte: new Date() } },
      take: 100,
      orderBy: { expiresAt: "asc" },
      select: { id: true },
    });
    let count = 0;
    for (const row of rows) {
      try {
        await this.transition(row.id, "CANCELLED", true);
        count++;
      } catch (e) {
        if (!(e instanceof AppError && e.status === 409)) throw e;
      }
    }
    return count;
  }
  async updateStock(changes: { id: string; version: number; stock: number }[]) {
    if (new Set(changes.map((x) => x.id)).size !== changes.length)
      throw new AppError(400, "Variante repetida");
    return this.atomic(async (tx) => {
      for (const c of [...changes].sort((a, b) => a.id.localeCompare(b.id))) {
        const before = await tx.productVariant.findUnique({
          where: { id: c.id },
          include: { product: { select: { isArchived: true } } },
        });
        if (!before) throw new AppError(404, "Variante no encontrada");
        if (before.isArchived || before.product.isArchived)
          throw new AppError(
            409,
            "El producto o la variante está archivado; recarga la vista"
          );
        const result = await tx.productVariant.updateMany({
          where: { id: c.id, version: c.version },
          data: { stock: c.stock, version: { increment: 1 } },
        });
        if (!result.count)
          throw new AppError(
            409,
            "El inventario cambió; recarga antes de guardar"
          );
        if (before.stock === 0 && c.stock > 0) await this.enqueue(tx, c.id);
      }
    });
  }
  async subscribe(email: string, variantId: string, reactivate: boolean) {
    return new SubscribeToRestockUseCase(this.db, (work) =>
      this.atomic(work)
    ).execute(email, variantId, reactivate);
  }
  async unsubscribe(token: string) {
    await this.atomic(async (tx) => {
      const s = await tx.restockSubscription.findUnique({
        where: { unsubscribeToken: token },
      });
      if (!s) return;
      await tx.restockSubscription.update({
        where: { id: s.id },
        data: { status: "UNSUBSCRIBED" },
      });
      await tx.notification.updateMany({
        where: { subscriptionId: s.id, status: { in: ["PENDING", "FAILED"] } },
        data: { status: "CANCELLED" },
      });
    });
  }
  /** `variants` only applies to a new product; existing ones have their own routes. */
  async saveProduct(
    input: ProductInput & { variants?: InitialVariant[] },
    productId?: string,
    actor?: string
  ) {
    if (new Set(input.images.map((im) => im.path)).size !== input.images.length)
      throw new AppError(400, "Imagen repetida");
    if (
      new Set(input.complementaryIds).size !== input.complementaryIds.length ||
      input.complementaryIds.includes(productId || "")
    )
      throw new AppError(400, "Productos complementarios inválidos");
    const {
      categoryIds,
      images,
      measurements,
      complementaryIds,
      variants = [],
      version,
      ...fields
    } = input;
    return this.atomic(async (tx) => {
      const data = {
        ...fields,
        modelHeightCm:
          fields.modelHeightCm === null ? null : fields.modelHeightCm,
      };
      let id = productId;
      let unarchived = false;
      if (id) {
        const prior = await tx.product.findUnique({
          where: { id },
          select: { isArchived: true },
        });
        unarchived = !!prior?.isArchived && !data.isArchived;
        const r = await tx.product.updateMany({
          where: { id, version: version ?? -1 },
          data: { ...data, version: { increment: 1 } },
        });
        if (!r.count)
          throw new AppError(409, "El producto cambió; recarga la vista");
      } else {
        id = (await tx.product.create({ data })).id;
        if (variants.length)
          await tx.productVariant.createMany({
            data: variants.map((v) => ({ ...v, productId: id! })),
          });
      }
      const photoColors = new Set(
        images.flatMap((im) => (im.color ? [im.color] : []))
      );
      if (photoColors.size) {
        const known = new Set(
          (
            await tx.productVariant.findMany({
              where: { productId: id },
              select: { color: true },
            })
          ).map((v) => v.color)
        );
        if ([...photoColors].some((c) => !known.has(c)))
          throw new AppError(400, "Color de imagen inválido");
      }
      const previous = (
        await tx.productImage.findMany({
          where: { productId: id },
          select: { path: true },
        })
      ).map((im) => im.path);
      const paths = images.map((im) => im.path);
      await attachMedia(tx, paths, previous, actor);
      await tx.productCategory.deleteMany({ where: { productId: id } });
      await tx.productImage.deleteMany({ where: { productId: id } });
      await tx.sizeMeasurement.deleteMany({ where: { productId: id } });
      await tx.productComplement.deleteMany({ where: { productId: id } });
      await tx.productCategory.createMany({
        data: [...new Set(categoryIds)].map((categoryId) => ({
          productId: id!,
          categoryId,
        })),
      });
      if (images.length)
        await tx.productImage.createMany({
          data: images.map((im, position) => ({
            ...im,
            productId: id!,
            position,
          })),
        });
      await detachMedia(tx, previous, paths);
      if (measurements.length)
        await tx.sizeMeasurement.createMany({
          data: measurements.map((m) => ({ ...m, productId: id! })),
        });
      if (complementaryIds.length)
        await tx.productComplement.createMany({
          data: complementaryIds.map((complementaryId, position) => ({
            productId: id!,
            complementaryId,
            position,
          })),
        });
      if (unarchived) await this.enqueueAvailable(tx, { productId: id });
      return tx.product.findUniqueOrThrow({
        where: { id },
        include: productInclude,
      });
    });
  }
  async rateLimit(key: string, limit: number) {
    const slot = Math.floor(Date.now() / 60000);
    const result = await this.db.rateLimit.upsert({
      where: { key: key + ":" + slot },
      create: {
        key: key + ":" + slot,
        expiresAt: new Date((slot + 2) * 60000),
      },
      update: { count: { increment: 1 } },
    });
    if (result.count > limit)
      throw new AppError(429, "Demasiadas solicitudes; intenta en un minuto");
  }
}
