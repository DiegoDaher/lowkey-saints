import { Prisma, type PrismaClient } from "../../generated/prisma/client.ts";
import { AppError, hash } from "../../domain.ts";
import type { ShopService } from "../../service.ts";
import {
  catalogFacetCategoriesWhere,
  catalogOrderBy,
  catalogWhere,
} from "../../catalog/application/GetCatalogFilteredUseCase.ts";
import { StartStripeCheckoutUseCase } from "../../payments/application/StartStripeCheckoutUseCase.ts";
import type { StripeGateway } from "../../payments/infra/StripeGateway.ts";
import { PAGE_ROWS, type ProductDetail } from "../domain/BotMessages.ts";
import type { ConversationContext } from "../domain/ConversationContext.ts";

/**
 * Everything the bot reads from or asks of the store. It reuses the catalog
 * rules of the website and the same order use case, so the bot can never show
 * a sold-out item as available or price an order differently.
 */
export type BotStore = {
  readonly onlinePayments: boolean;
  categories(): Promise<{ slug: string; name: string }[]>;
  products(
    slug: string | null,
    page: number
  ): Promise<{
    items: { id: string; name: string; price: Prisma.Decimal }[];
    hasMore: boolean;
  }>;
  product(
    id: string,
    page: number
  ): Promise<{ detail: ProductDetail; hasMore: boolean } | null>;
  variant(id: string): Promise<{ label: string; stock: number } | null>;
  /** Current price and stock of each cart line; unavailable lines have stock 0. */
  cartLines(cart: ConversationContext["cart"]): Promise<
    {
      variantId: string;
      label: string;
      quantity: number;
      unitPrice: Prisma.Decimal;
      stock: number;
    }[]
  >;
  hold(input: HoldInput): Promise<HeldOrder>;
  checkoutUrl(order: HeldOrder): Promise<string>;
  recentOrders(waId: string): Promise<
    {
      orderNumber: number;
      status: string;
      paymentStatus: string;
      totalAmount: Prisma.Decimal;
      currency: string;
      expiresAt: Date;
    }[]
  >;
};

export type HoldInput = {
  conversationId: string;
  waId: string;
  clientName: string;
  clientEmail?: string;
  method: "STRIPE" | "WHATSAPP";
  cart: ConversationContext["cart"];
  cartVersion: number;
};

export type HeldOrder = Awaited<ReturnType<ShopService["createOrder"]>>;

/** Deterministic UUID-shaped key: a redelivered message reuses the same order. */
export async function holdKey(input: HoldInput) {
  const h = await hash(
    [
      "wa",
      input.conversationId,
      input.cartVersion,
      input.method,
      input.clientName,
      input.clientEmail ?? "",
    ].join(":")
  );
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(
    17,
    20
  )}-${h.slice(20, 32)}`;
}

const variantLabel = (v: {
  size: string;
  color: string;
  product: { name: string };
}) => `${v.product.name} · ${v.size} · ${v.color}`;

export function createBotStore(deps: {
  db: PrismaClient;
  shop: ShopService;
  stripe: StripeGateway | null;
  siteUrl: string | null;
  publicImageUrl: (path: string) => string;
}): BotStore {
  const { db, shop, stripe, siteUrl } = deps;
  const available = {
    isArchived: false,
    stock: { gt: 0 },
    product: { isArchived: false },
  } satisfies Prisma.ProductVariantWhereInput;
  return {
    onlinePayments: !!stripe && !!siteUrl?.startsWith("https://"),
    async categories() {
      return db.category.findMany({
        where: catalogFacetCategoriesWhere,
        select: { slug: true, name: true },
        orderBy: { name: "asc" },
        take: PAGE_ROWS,
      });
    },
    async products(slug, page) {
      const rows = await db.product.findMany({
        where: catalogWhere({
          page,
          ...(slug ? { category: slug } : {}),
          sizes: [],
          colors: [],
          sort: "recientes",
        }),
        orderBy: catalogOrderBy("recientes"),
        skip: (page - 1) * PAGE_ROWS,
        take: PAGE_ROWS + 1,
        select: { id: true, name: true, salePrice: true },
      });
      return {
        items: rows
          .slice(0, PAGE_ROWS)
          .map((p) => ({ id: p.id, name: p.name, price: p.salePrice })),
        hasMore: rows.length > PAGE_ROWS,
      };
    },
    async product(id, page) {
      const p = await db.product.findFirst({
        where: { id, isArchived: false },
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          salePrice: true,
          images: {
            orderBy: [{ position: "asc" }],
            take: 1,
            select: { path: true },
          },
        },
      });
      if (!p) return null;
      const variants = await db.productVariant.findMany({
        where: { ...available, productId: id },
        orderBy: [{ color: "asc" }, { size: "asc" }, { id: "asc" }],
        skip: (page - 1) * PAGE_ROWS,
        take: PAGE_ROWS + 1,
        select: { id: true, size: true, color: true, stock: true },
      });
      return {
        detail: {
          id: p.id,
          name: p.name,
          description: p.description,
          price: p.salePrice,
          imageUrl:
            p.images[0] && /\.(jpe?g|png)$/i.test(p.images[0].path)
              ? deps.publicImageUrl(p.images[0].path)
              : null,
          pageUrl: siteUrl?.startsWith("https://")
            ? `${siteUrl.replace(/\/$/, "")}/productos/${encodeURIComponent(p.slug)}`
            : null,
          variants: variants.slice(0, PAGE_ROWS),
        },
        hasMore: variants.length > PAGE_ROWS,
      };
    },
    async variant(id) {
      const v = await db.productVariant.findFirst({
        where: { ...available, id },
        select: {
          size: true,
          color: true,
          stock: true,
          product: { select: { name: true } },
        },
      });
      return v ? { label: variantLabel(v), stock: v.stock } : null;
    },
    async cartLines(cart) {
      if (!cart.length) return [];
      const variants = await db.productVariant.findMany({
        where: { id: { in: cart.map((l) => l.variantId) } },
        select: {
          id: true,
          size: true,
          color: true,
          stock: true,
          isArchived: true,
          product: {
            select: { name: true, salePrice: true, isArchived: true },
          },
        },
      });
      const byId = new Map(variants.map((v) => [v.id, v]));
      return cart.map((line) => {
        const v = byId.get(line.variantId);
        const sellable = v && !v.isArchived && !v.product.isArchived;
        return {
          variantId: line.variantId,
          label: v ? variantLabel(v) : line.label,
          quantity: line.quantity,
          unitPrice: v ? v.product.salePrice : new Prisma.Decimal(0),
          stock: sellable ? v.stock : 0,
        };
      });
    },
    async hold(input) {
      return shop.createOrder({
        idempotencyKey: await holdKey(input),
        clientName: input.clientName,
        clientPhone: input.waId,
        items: input.cart.map((l) => ({
          variantId: l.variantId,
          quantity: l.quantity,
        })),
        paymentMethod: input.method,
        ...(input.clientEmail ? { clientEmail: input.clientEmail } : {}),
        whatsappConversationId: input.conversationId,
      });
    },
    async checkoutUrl(order) {
      if (!stripe || !siteUrl)
        throw new AppError(503, "El pago en línea aún no está disponible");
      return new StartStripeCheckoutUseCase(db, stripe, siteUrl).execute(order);
    },
    async recentOrders(waId) {
      // Mexican web orders may carry the 10-digit local number only.
      const phones = waId.startsWith("52")
        ? [...new Set([waId, waId.slice(-10)])]
        : [waId];
      return db.order.findMany({
        where: { clientPhone: { in: phones } },
        orderBy: { createdAt: "desc" },
        take: 3,
        select: {
          orderNumber: true,
          status: true,
          paymentStatus: true,
          totalAmount: true,
          currency: true,
          expiresAt: true,
        },
      });
    },
  };
}
