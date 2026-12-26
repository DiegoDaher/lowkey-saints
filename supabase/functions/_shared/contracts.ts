import { z } from "zod";
import {
  orderStatuses,
  type OrderStatus,
  type OrderAction,
} from "./orders/domain/OrderStateValidator.ts";
import type { CatalogFilters } from "./catalog/domain/CatalogFilters.ts";
export type { OrderStatus, OrderAction };
export const orderStatusInput = z.enum(orderStatuses);
export const id = z.string().uuid();
export const money = z
  .string()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, "Importe inválido");
const text = z.string().trim().min(1, "Campo obligatorio").max(200);
/** Límites compartidos por los formularios del admin y los esquemas. */
export const fieldLimits = {
  name: 80,
  slug: 80,
  size: 30,
  color: 60,
  sku: 80,
  alt: 200,
  modelSize: 30,
  description: 10000,
  materials: 2000,
  specifications: 5000,
  stockMax: 100000,
  moneyIntDigits: 8,
  cmIntDigits: 3,
  thresholdMax: 100,
  email: 254,
} as const;
const maxChars = (n: number) => `Máximo ${n} caracteres`;
const limitedText = (n: number) => text.max(n, maxChars(n));
/** Centímetros: Decimal(5,2) en la base, siempre mayor que cero. */
export const centimeters = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,2})?$/, "Usa hasta 3 enteros y 2 decimales")
  .refine((v) => Number(v) > 0, "Debe ser mayor que 0");
export const skuPattern = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const filterText = z
  .string()
  .trim()
  .max(100)
  .optional()
  .transform((value) => value || undefined);
const filterMoney = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined)
  .pipe(money.optional());
export const catalogQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    category: filterText,
    q: filterText,
    min: filterMoney,
    max: filterMoney,
    size: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
    color: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
    // "relevancia" is the legacy UI default and maps to newest first.
    sort: z
      .enum(["relevancia", "recientes", "precio-asc", "precio-desc"])
      .default("recientes"),
  })
  .refine((v) => !v.min || !v.max || Number(v.min) <= Number(v.max), {
    message: "El precio mínimo no puede superar al máximo",
    path: ["min"],
  })
  .transform((v): CatalogFilters => ({
    page: v.page,
    category: v.category,
    q: v.q,
    min: v.min,
    max: v.max,
    sizes: v.size,
    colors: v.color,
    sort: v.sort === "relevancia" ? "recientes" : v.sort,
  }));
export const orderInput = z
  .object({
    idempotencyKey: id,
    clientName: text.max(100),
    clientPhone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{8,25}$/)
      .transform((value) => value.replace(/[+ ()-]/g, ""))
      .refine((value) => /^\d{8,15}$/.test(value), "Teléfono inválido"),
    items: z
      .array(
        z.object({ variantId: id, quantity: z.number().int().min(1).max(20) })
      )
      .min(1)
      .max(50),
    paymentMethod: z.enum(["WHATSAPP", "STRIPE"]).default("WHATSAPP"),
    clientEmail: z
      .string()
      .trim()
      .toLowerCase()
      .max(254)
      .pipe(z.email())
      .optional(),
  })
  .strict()
  .refine((v) => v.paymentMethod !== "STRIPE" || !!v.clientEmail, {
    message: "El correo es obligatorio para pagar en línea",
    path: ["clientEmail"],
  });
export const subscriptionInput = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((v) => v.trim().toLowerCase()),
    variantId: id,
    reactivate: z.boolean().default(false),
  })
  .strict();
/** Outcome of POST /v1/restock, shared with the storefront form (LOG-05). */
export const restockResults = [
  "created",
  "active",
  "reactivated",
  "unsubscribed",
] as const;
export type RestockResult = (typeof restockResults)[number];
/** Backoffice restock list and retries (LOG-06). */
export const subscriptionStatuses = [
  "ACTIVE",
  "NOTIFIED",
  "UNSUBSCRIBED",
] as const;
export const notificationStatuses = [
  "PENDING",
  "PROCESSING",
  "SENT",
  "FAILED",
  "CANCELLED",
] as const;
export type NotificationStatus = (typeof notificationStatuses)[number];
export const restockAdminQuery = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  status: z.enum(subscriptionStatuses).optional(),
  delivery: z.enum(notificationStatuses).optional(),
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => v || undefined),
});
export const retryInput = z
  .object({ notificationId: id, force: z.boolean().default(false) })
  .strict();
export const stockInput = z
  .object({
    changes: z
      .array(
        z.object({
          id,
          version: z.number().int().nonnegative(),
          stock: z.number().int().min(0).max(100000),
        })
      )
      .min(1)
      .max(100)
      .refine(
        (changes) =>
          new Set(changes.map((change) => change.id)).size === changes.length,
        "Variante repetida"
      ),
  })
  .strict();
const measurement = z.object({
  size: limitedText(fieldLimits.size),
  chestCm: centimeters.nullable(),
  waistCm: centimeters.nullable(),
  hipCm: centimeters.nullable(),
});
export const productInput = z
  .object({
    name: limitedText(fieldLimits.name),
    slug: z
      .string()
      .min(1, "Campo obligatorio")
      .max(fieldLimits.slug, maxChars(fieldLimits.slug))
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Solo minúsculas, números y guiones"
      ),
    description: z
      .string()
      .max(fieldLimits.description, maxChars(fieldLimits.description)),
    materials: z
      .string()
      .max(fieldLimits.materials, maxChars(fieldLimits.materials)),
    specifications: z
      .string()
      .max(fieldLimits.specifications, maxChars(fieldLimits.specifications)),
    salePrice: money,
    isArchived: z.boolean().default(false),
    version: z.number().int().nonnegative().optional(),
    modelHeightCm: centimeters.nullable(),
    modelSize: z
      .string()
      .trim()
      .max(fieldLimits.modelSize, maxChars(fieldLimits.modelSize))
      .nullable()
      .transform((v) => v || null),
    categoryIds: z
      .array(id)
      .min(1, "Elige al menos una categoría")
      .max(20, "Máximo 20 categorías"),
    images: z
      .array(
        z.object({
          path: z.string().regex(/^[a-f0-9-]+\.(jpg|png|webp)$/),
          alt: z.string().max(fieldLimits.alt, maxChars(fieldLimits.alt)),
          color: z.string().trim().max(60).nullable().default(null),
        })
      )
      .max(12, "Máximo 12 fotografías")
      .refine(
        (images) => new Set(images.map((im) => im.path)).size === images.length,
        "Imagen repetida"
      ),
    measurements: z.array(measurement).max(30, "Máximo 30 tallas"),
    complementaryIds: z.array(id).max(3, "Máximo 3 prendas"),
  })
  .strict();
export const variantInput = z
  .object({
    productId: id,
    size: limitedText(fieldLimits.size),
    color: limitedText(fieldLimits.color),
    colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color inválido"),
    sku: limitedText(fieldLimits.sku).regex(
      skuPattern,
      "Solo mayúsculas, números y guiones"
    ),
  })
  .strict();
/** Variant captured together with a new product; stock may start above zero. */
const initialVariant = variantInput.omit({ productId: true }).extend({
  stock: z
    .number()
    .int("Usa unidades enteras")
    .min(0, "No puede ser negativo")
    .max(fieldLimits.stockMax, `Máximo ${fieldLimits.stockMax} unidades`),
});
/** POST /v1/admin/products: the product and its variants in one transaction. */
export const productCreateInput = productInput.extend({
  variants: z
    .array(initialVariant)
    .max(100, "Máximo 100 variantes")
    .default([])
    .superRefine((variants, ctx) => {
      const skus = new Set<string>();
      const combinations = new Set<string>();
      variants.forEach((v, i) => {
        const combination = JSON.stringify([
          v.size.toLowerCase(),
          v.color.toLowerCase(),
        ]);
        if (combinations.has(combination))
          ctx.addIssue({
            code: "custom",
            path: [i, "size"],
            message: "Talla y color repetidos",
          });
        if (skus.has(v.sku))
          ctx.addIssue({
            code: "custom",
            path: [i, "sku"],
            message: "SKU repetido",
          });
        combinations.add(combination);
        skus.add(v.sku);
      });
    }),
});
export type InitialVariant = z.infer<typeof initialVariant>;
/** POST /v1/admin/products/draft: photos already uploaded plus free notes. */
export const productDraftInput = z
  .object({
    imagePaths: z
      .array(z.string().regex(/^[a-f0-9-]+\.(jpg|png|webp)$/))
      .min(1, "Sube al menos una fotografía")
      .max(8, "Máximo 8 fotografías")
      .refine((v) => new Set(v).size === v.length, "Imagen repetida"),
    notes: z.string().trim().max(2000, maxChars(2000)).default(""),
  })
  .strict();
/** Unsaved suggestion; an administrator reviews it in the product editor. */
export interface ProductProposal {
  name: string;
  slug: string;
  description: string;
  materials: string;
  specifications: string;
  /** Empty when neither the notes nor a label state it. */
  salePrice: string;
  modelHeightCm: string | null;
  modelSize: string | null;
  categoryIds: string[];
  measurements: CatalogProduct["measurements"];
  colors: {
    name: string;
    hex: string;
    sizes: { size: string; sku: string; stock: number }[];
  }[];
  images: { path: string; url: string; alt: string; color: string | null }[];
  /** What to complete or confirm before saving, in Spanish. */
  warnings: string[];
}
export const statusInput = z
  .object({ status: z.enum(["CONFIRMED", "SHIPPED", "CANCELLED"]) })
  .strict();
/** Parsed order; direct callers (tests, jobs) may omit the WhatsApp default. */
export type CreateOrderInput = Omit<
  z.infer<typeof orderInput>,
  "paymentMethod"
> & {
  paymentMethod?: z.infer<typeof orderInput>["paymentMethod"];
  /** Set only by the WhatsApp bot; the public endpoint cannot send it. */
  whatsappConversationId?: string;
};
export type ProductInput = z.infer<typeof productInput>;
export const archiveInput = z
  .object({
    version: z.number().int().nonnegative(),
    isArchived: z.boolean(),
  })
  .strict();
export const variantUpdateInput = variantInput
  .omit({ productId: true })
  .partial()
  .extend({
    version: z.number().int().nonnegative(),
    isArchived: z.boolean().optional(),
  })
  .strict();
export interface CatalogProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  materials: string;
  specifications: string;
  salePrice: string;
  isArchived: boolean;
  version: number;
  modelHeightCm: string | null;
  modelSize: string | null;
  images: {
    id: string;
    path: string;
    alt: string;
    color: string | null;
    position: number;
    url: string;
  }[];
  categories: { category: { id: string; name: string; slug: string } }[];
  measurements: {
    size: string;
    chestCm: string | null;
    waistCm: string | null;
    hipCm: string | null;
  }[];
  variants: {
    id: string;
    size: string;
    color: string;
    colorHex: string;
    sku: string;
    stock: number;
    version: number;
    isArchived: boolean;
  }[];
  complements?: { complementary: CatalogProduct }[];
}
export type CatalogCardProduct = Pick<
  CatalogProduct,
  | "id"
  | "name"
  | "slug"
  | "description"
  | "salePrice"
  | "isArchived"
  | "images"
  | "categories"
> & {
  variants: Pick<
    CatalogProduct["variants"][number],
    "size" | "color" | "colorHex" | "stock"
  >[];
};
export type PaymentMethod = "WHATSAPP" | "STRIPE";
export type PaymentStatus =
  "UNPAID" | "AWAITING_TRANSFER" | "PAID" | "FAILED" | "PAID_AFTER_EXPIRY";
export interface OrderReceipt {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  totalAmount: string;
  expiresAt: string;
  whatsappUrl: string;
  paymentMethod?: PaymentMethod;
  /** Stripe Checkout page; only for STRIPE orders. */
  checkoutUrl?: string;
}
/** GET /v1/orders/:id: what the confirmation page needs, no personal data. */
export interface PublicOrderStatus {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  totalAmount: string;
  expiresAt: string;
  paymentInstructionsUrl: string | null;
}
export interface AdminOrder {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  availableActions: OrderAction[];
  createdAt: string;
  updatedAt: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string | null;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paidAt: string | null;
  totalAmount: string;
  expiresAt: string;
  items: {
    productName: string;
    size: string;
    color: string;
    quantity: number;
    price: string;
  }[];
}

export interface OrderHistoryEntry {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  createdAt: string;
  source: "CHECKOUT" | "MANUAL" | "EXPIRATION" | "PAYMENT";
  actorId: string | null;
}

/** ADM-06 · Usuarios del panel. */
export const adminRoleInput = z.enum(["ADMIN", "OPERATOR"]);
export const inviteUserInput = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Correo inválido")
      .max(fieldLimits.email, maxChars(fieldLimits.email)),
    role: adminRoleInput,
  })
  .strict();
export const changeRoleInput = z.object({ role: adminRoleInput }).strict();
/** PENDING is never set by hand: only confirming the invitation activates. */
export const changeStatusInput = z
  .object({ status: z.enum(["ACTIVE", "DISABLED"]) })
  .strict();
export const adminUserFilters = [
  "all",
  "pending",
  "active",
  "disabled",
] as const;
export const usersQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  status: z.enum(adminUserFilters).default("all"),
});
