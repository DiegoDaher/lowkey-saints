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
const text = z.string().trim().min(1).max(200);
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
  })
  .strict();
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
  size: text.max(30),
  chestCm: money.nullable(),
  waistCm: money.nullable(),
  hipCm: money.nullable(),
});
export const productInput = z
  .object({
    name: text,
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(150),
    description: z.string().max(10000),
    materials: z.string().max(2000),
    specifications: z.string().max(5000),
    salePrice: money,
    isArchived: z.boolean().default(false),
    version: z.number().int().nonnegative().optional(),
    modelHeightCm: money.nullable(),
    modelSize: z.string().max(30).nullable(),
    categoryIds: z.array(id).min(1).max(20),
    images: z
      .array(
        z.object({
          path: z.string().regex(/^[a-f0-9-]+\.(jpg|png|webp)$/),
          alt: z.string().max(200),
          color: z.string().trim().max(60).nullable().default(null),
        })
      )
      .max(12)
      .refine(
        (images) => new Set(images.map((im) => im.path)).size === images.length,
        "Imagen repetida"
      ),
    measurements: z.array(measurement).max(30),
    complementaryIds: z.array(id).max(3),
  })
  .strict();
export const variantInput = z
  .object({
    productId: id,
    size: text.max(30),
    color: text.max(60),
    colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    sku: text.max(80),
  })
  .strict();
export const statusInput = z
  .object({ status: z.enum(["CONFIRMED", "SHIPPED", "CANCELLED"]) })
  .strict();
export type CreateOrderInput = z.infer<typeof orderInput>;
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
export interface OrderReceipt {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  totalAmount: string;
  expiresAt: string;
  whatsappUrl: string;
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
  source: "CHECKOUT" | "MANUAL" | "EXPIRATION";
  actorId: string | null;
}
