"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/lib/api";

export interface StoreCategory {
  name: string;
  /** Valor que va en la URL (`?categoria=`); la API acepta slug o nombre. */
  slug: string;
}

export interface CatalogFacets {
  sizes: string[];
  colors: { name: string; hex: string }[];
  /** Solo las categorías con al menos un producto disponible. */
  categories: StoreCategory[];
}

let facetsRequest: Promise<CatalogFacets | null> | null = null;
let categoriesRequest: Promise<StoreCategory[]> | null = null;

/**
 * Opciones de filtro del catálogo completo. `null` si la API no las ofrece
 * (por ejemplo, una versión anterior sin `/catalog/facets`).
 */
export function loadCatalogFacets(): Promise<CatalogFacets | null> {
  facetsRequest ??= api<Partial<CatalogFacets>>("/catalog/facets").then(
    (facets) =>
      Array.isArray(facets.sizes) && Array.isArray(facets.colors)
        ? {
            sizes: facets.sizes,
            colors: facets.colors,
            categories: Array.isArray(facets.categories)
              ? facets.categories
              : [],
          }
        : null,
    () => {
      facetsRequest = null;
      return null;
    }
  );
  return facetsRequest;
}

/**
 * Categorías para navegar: las que tienen productos según las facetas; si no
 * están disponibles, todas las de la tienda. Una sola petición por página.
 */
export function loadCategories(): Promise<StoreCategory[]> {
  categoriesRequest ??= loadCatalogFacets()
    .then(async (facets) => {
      if (facets?.categories.length) return facets.categories;
      const rows = await api<{ name: string; slug?: string }[]>("/categories");
      return rows.map((row) => ({
        name: row.name,
        slug: row.slug || row.name,
      }));
    })
    .catch((error) => {
      categoriesRequest = null;
      throw error;
    });
  return categoriesRequest;
}

/** Categorías que el servidor ya cargó (ver `src/lib/store-categories.ts`). */
const ServerCategories = createContext<StoreCategory[]>([]);

export function StoreCategoriesProvider({
  categories,
  children,
}: {
  categories: StoreCategory[];
  children: ReactNode;
}) {
  return (
    <ServerCategories.Provider value={categories}>
      {children}
    </ServerCategories.Provider>
  );
}

/**
 * Categorías para navegar. Usa las que vienen en el HTML del servidor, así el
 * header aparece completo desde el primer render. Solo si el servidor no
 * pudo cargarlas las pide desde el navegador.
 */
export function useCategories(): StoreCategory[] {
  const server = useContext(ServerCategories);
  const [fetched, setFetched] = useState<StoreCategory[]>([]);
  const fromServer = server.length > 0;
  useEffect(() => {
    if (fromServer) return;
    let active = true;
    loadCategories()
      .then((rows) => active && setFetched(rows))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [fromServer]);
  return fromServer ? server : fetched;
}

export function useCatalogFacets(): CatalogFacets | null {
  const [facets, setFacets] = useState<CatalogFacets | null>(null);
  useEffect(() => {
    let active = true;
    void loadCatalogFacets().then((value) => active && setFacets(value));
    return () => {
      active = false;
    };
  }, []);
  return facets;
}

/** Nombre visible para un valor de `?categoria=` (slug o nombre). */
export function categoryLabel(
  categories: readonly StoreCategory[],
  value: string
): string {
  const lower = value.toLowerCase();
  return (
    categories.find(
      (c) => c.slug.toLowerCase() === lower || c.name.toLowerCase() === lower
    )?.name ?? value
  );
}
