/** Solo para Server Components (StoreShell). */
import { api } from "@/lib/api";
import type { StoreCategory } from "@/components/catalog/useCategories";

/** Segundos que el servidor reutiliza las categorías antes de pedirlas otra vez. */
const REVALIDATE_SECONDS = 300;

/**
 * Categorías de navegación para el HTML inicial: las que tienen productos
 * (facetas) o, si ese endpoint no existe, todas. Se cachean 5 minutos, así las
 * páginas de la tienda siguen siendo estáticas. `[]` si la API no responde:
 * entonces el navegador las pide por su cuenta.
 */
export async function loadStoreCategories(): Promise<StoreCategory[]> {
  const cached = { next: { revalidate: REVALIDATE_SECONDS } };
  try {
    const facets = await api<{ categories?: StoreCategory[] }>(
      "/catalog/facets",
      cached
    ).catch(() => null);
    if (facets?.categories?.length) return facets.categories;
    const rows = await api<{ name: string; slug?: string }[]>(
      "/categories",
      cached
    );
    return rows.map((row) => ({ name: row.name, slug: row.slug || row.name }));
  } catch {
    return [];
  }
}
