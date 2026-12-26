import { z } from "zod";

/** Same bounds as POST /v1/orders, so the cart always becomes a valid order. */
export const MAX_CART_LINES = 10;
export const MAX_QUANTITY = 20;

const uuid = z.string().uuid();

export const conversationContext = z.object({
  cart: z
    .array(
      z.object({
        variantId: uuid,
        quantity: z.number().int().min(1).max(MAX_QUANTITY),
        /** Display only; the order recomputes the price on the server. */
        label: z.string().max(120),
      })
    )
    .max(MAX_CART_LINES)
    .default([]),
  /** Bumped whenever the cart changes; part of the order idempotency key. */
  cartVersion: z.number().int().min(0).default(0),
  pendingVariantId: uuid.optional(),
  awaiting: z.enum(["name", "email"]).optional(),
  payWith: z.enum(["STRIPE", "WHATSAPP"]).optional(),
  clientName: z.string().max(100).optional(),
  clientEmail: z.string().max(254).optional(),
  /** Consecutive messages the bot did not understand. */
  misses: z.number().int().min(0).default(0),
  /** Consecutive invalid answers to the requested field. */
  invalidAnswers: z.number().int().min(0).default(0),
});
export type ConversationContext = z.infer<typeof conversationContext>;

export const emptyContext = (): ConversationContext =>
  conversationContext.parse({});

/** A context written by an older version, or corrupted, restarts empty. */
export function readContext(value: unknown): ConversationContext {
  const parsed = conversationContext.safeParse(value ?? {});
  return parsed.success ? parsed.data : emptyContext();
}

/**
 * Ids the bot puts on buttons and list rows. They are parsed, never trusted:
 * an old button tapped hours later still goes through the same checks.
 */
export type ReplyAction =
  | { type: "menu" }
  | { type: "catalog" }
  | { type: "orders" }
  | { type: "human" }
  | { type: "category"; slug: string | null; page: number }
  | { type: "product"; productId: string; page: number }
  | { type: "variant"; variantId: string }
  | { type: "quantity"; quantity: number }
  | { type: "cart"; action: "view" | "hold" | "more" | "clear" }
  | { type: "pay"; method: "STRIPE" | "WHATSAPP" };

const SLUG = /^[a-z0-9-]{1,80}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const replyId = {
  menu: "m:menu",
  catalog: "m:cat",
  orders: "m:ord",
  human: "m:hum",
  category: (slug: string | null, page = 1) => `c:${slug ?? "*"}:${page}`,
  product: (productId: string, page = 1) => `p:${productId}:${page}`,
  variant: (variantId: string) => `v:${variantId}`,
  quantity: (n: number) => `q:${n}`,
  cart: (action: "view" | "hold" | "more" | "clear") => `k:${action}`,
  pay: (method: "STRIPE" | "WHATSAPP") =>
    method === "STRIPE" ? "pay:online" : "pay:person",
};

export function parseReplyId(id: string): ReplyAction | null {
  if (id === replyId.menu) return { type: "menu" };
  if (id === replyId.catalog) return { type: "catalog" };
  if (id === replyId.orders) return { type: "orders" };
  if (id === replyId.human) return { type: "human" };
  if (id === "pay:online") return { type: "pay", method: "STRIPE" };
  if (id === "pay:person") return { type: "pay", method: "WHATSAPP" };
  const [kind, a, b] = id.split(":");
  const page = Number(b ?? "1");
  const validPage = Number.isInteger(page) && page >= 1 && page <= 100;
  if (kind === "c" && a && validPage && (a === "*" || SLUG.test(a)))
    return { type: "category", slug: a === "*" ? null : a, page };
  if (kind === "p" && a && UUID.test(a) && validPage)
    return { type: "product", productId: a, page };
  if (kind === "v" && a && UUID.test(a))
    return { type: "variant", variantId: a };
  if (kind === "q" && /^\d{1,2}$/.test(a ?? "")) {
    const quantity = Number(a);
    if (quantity >= 1 && quantity <= MAX_QUANTITY)
      return { type: "quantity", quantity };
  }
  if (kind === "k" && ["view", "hold", "more", "clear"].includes(a ?? ""))
    return {
      type: "cart",
      action: a as "view" | "hold" | "more" | "clear",
    };
  return null;
}

/** Adds to an existing line instead of duplicating the variant. */
export function addToCart(
  context: ConversationContext,
  line: { variantId: string; quantity: number; label: string }
): ConversationContext | "full" | "too-many" {
  const existing = context.cart.find((l) => l.variantId === line.variantId);
  if (existing && existing.quantity + line.quantity > MAX_QUANTITY)
    return "too-many";
  if (!existing && context.cart.length >= MAX_CART_LINES) return "full";
  const cart = existing
    ? context.cart.map((l) =>
        l.variantId === line.variantId
          ? { ...l, quantity: l.quantity + line.quantity }
          : l
      )
    : [...context.cart, line];
  return {
    ...context,
    cart,
    cartVersion: context.cartVersion + 1,
    pendingVariantId: undefined,
  };
}
