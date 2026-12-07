import type { MetadataRoute } from "next";
import { api } from "@/lib/api";
import { siteUrl } from "@/lib/site-url";
import type { CatalogCardProduct } from "../../supabase/functions/_shared/contracts";

const STATIC_PAGES: {
  path: string;
  changeFrequency: "daily" | "weekly" | "monthly" | "yearly";
  priority: number;
}[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/catalogo", changeFrequency: "daily", priority: 0.9 },
  { path: "/envios", changeFrequency: "monthly", priority: 0.5 },
  { path: "/preguntas-frecuentes", changeFrequency: "monthly", priority: 0.5 },
  { path: "/contacto", changeFrequency: "monthly", priority: 0.4 },
  { path: "/cambios-y-devoluciones", changeFrequency: "yearly", priority: 0.3 },
  { path: "/aviso-de-privacidad", changeFrequency: "yearly", priority: 0.2 },
];

/** Every catalog slug, page by page. An unreachable API yields no products. */
async function productSlugs(): Promise<string[]> {
  const slugs: string[] = [];
  try {
    for (let page = 1, pages = 1; page <= pages && page <= 50; page++) {
      const result = await api<{ items: CatalogCardProduct[]; pages: number }>(
        `/products?page=${page}`
      );
      slugs.push(...result.items.map((product) => product.slug));
      pages = result.pages;
    }
  } catch {}
  return slugs;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const url = (path: string) => new URL(path, base).href;
  const categories = await api<{ slug?: string }[]>("/categories")
    .then((rows) => rows.filter((row) => row.slug))
    .catch(() => []);
  return [
    ...STATIC_PAGES.map(({ path, ...rest }) => ({ url: url(path), ...rest })),
    ...categories.map((category) => ({
      url: url(`/catalogo?categoria=${encodeURIComponent(category.slug!)}`),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...(await productSlugs()).map((slug) => ({
      url: url(`/productos/${encodeURIComponent(slug)}`),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
