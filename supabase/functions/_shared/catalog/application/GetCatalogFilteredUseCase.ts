import type { Prisma } from "../../generated/prisma/client.ts";
import type {
  CatalogFilters,
  CatalogPage,
  ICatalogRepository,
} from "../domain/CatalogFilters.ts";

export const CATALOG_PAGE_SIZE = 24;

export function catalogWhere(
  filters: CatalogFilters
): Prisma.ProductWhereInput {
  const { category, q, min, max, sizes, colors } = filters;
  return {
    isArchived: false,
    ...(category
      ? {
          categories: {
            some: {
              category: { OR: [{ slug: category }, { name: category }] },
            },
          },
        }
      : {}),
    ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
    ...(min || max
      ? {
          salePrice: {
            ...(min ? { gte: min } : {}),
            ...(max ? { lte: max } : {}),
          },
        }
      : {}),
    // Sold-out products stay out of the catalog: at least one active variant
    // must have stock and, if size/color are filtered, match them too.
    variants: {
      some: {
        isArchived: false,
        stock: { gt: 0 },
        ...(sizes.length ? { size: { in: sizes } } : {}),
        ...(colors.length ? { color: { in: colors } } : {}),
      },
    },
  };
}

export function catalogOrderBy(
  sort: CatalogFilters["sort"]
): Prisma.ProductOrderByWithRelationInput[] {
  if (sort === "precio-asc") return [{ salePrice: "asc" }, { id: "asc" }];
  if (sort === "precio-desc") return [{ salePrice: "desc" }, { id: "asc" }];
  return [{ createdAt: "desc" }, { id: "asc" }];
}

/**
 * Variants that feed the catalog's size and color filter options: the same
 * rule as the catalog itself (active variant with stock on an active product),
 * so every option leads to at least one product.
 */
export const catalogFacetsWhere = {
  isArchived: false,
  stock: { gt: 0 },
  product: { isArchived: false },
} satisfies Prisma.ProductVariantWhereInput;

/** Categories with at least one product the catalog would show. */
export const catalogFacetCategoriesWhere = {
  products: {
    some: {
      product: catalogWhere({
        page: 1,
        sizes: [],
        colors: [],
        sort: "recientes",
      }),
    },
  },
} satisfies Prisma.CategoryWhereInput;

export interface CatalogFacets {
  sizes: string[];
  colors: { name: string; hex: string }[];
  categories: { name: string; slug: string }[];
}

/** Distinct sizes and colors (first hex seen wins), in input order, plus the categories that have products. */
export function catalogFacets(
  rows: readonly { size: string; color: string; colorHex: string }[],
  categories: readonly { name: string; slug: string }[] = []
): CatalogFacets {
  return {
    categories: categories.map(({ name, slug }) => ({ name, slug })),
    sizes: [...new Set(rows.map((r) => r.size))],
    colors: [
      ...new Map(
        rows.map((r) => [r.color, { name: r.color, hex: r.colorHex }])
      ).values(),
    ],
  };
}

export class GetCatalogFilteredUseCase<T> {
  constructor(private readonly repository: ICatalogRepository<T>) {}
  async execute(filters: CatalogFilters): Promise<CatalogPage<T>> {
    const { items, total } = await this.repository.findPage({
      where: catalogWhere(filters),
      orderBy: catalogOrderBy(filters.sort),
      skip: (filters.page - 1) * CATALOG_PAGE_SIZE,
      take: CATALOG_PAGE_SIZE,
    });
    return {
      items,
      total,
      page: filters.page,
      pages: Math.ceil(total / CATALOG_PAGE_SIZE),
    };
  }
}
