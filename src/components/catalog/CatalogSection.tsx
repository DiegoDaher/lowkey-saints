"use client";
import ProductGridSkeleton from "@/components/catalog/ProductGridSkeleton";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { catalogProduct } from "@/lib/catalog-product";
import type { CatalogCardProduct } from "../../../supabase/functions/_shared/contracts";
import type { Product } from "@/types/product";
import CatalogFilterDialog from "@/components/catalog/CatalogFilterDialog";
import {
  useCatalogFilters,
  type ProductCategory,
} from "@/components/catalog/CatalogFilterProvider";
import CatalogToolbar from "@/components/catalog/CatalogToolbar";
import ProductGrid from "@/components/catalog/ProductGrid";
import StoreAction from "@/components/ui/StoreAction";

export default function CatalogSection() {
  const { filters, setFilters, resetFilters } = useCatalogFilters();
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  const [sortOrder, setSortOrder] = useState("relevancia");
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>(["Todas"]);
  const [page, setPage] = useState(1);
  const [lastFilters, setLastFilters] = useState(filters);
  if (lastFilters !== filters) {
    setLastFilters(filters);
    setPage(1);
  }
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      try {
        const query = new URLSearchParams({
          page: String(page),
          sort: sortOrder,
        });
        if (filters.category !== "Todas")
          query.set("category", filters.category);
        if (filters.minPrice) query.set("min", filters.minPrice);
        if (filters.maxPrice) query.set("max", filters.maxPrice);
        filters.sizes.forEach((v) => query.append("size", v));
        filters.colors.forEach((v) => query.append("color", v));
        const result = await api<{
          items: CatalogCardProduct[];
          total: number;
          pages: number;
        }>("/products?" + query, { signal: controller.signal });
        setProducts(result.items.map(catalogProduct));
        setTotal(result.total);
        setPages(result.pages);
        setError("");
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [filters, page, sortOrder, reloadKey]);
  useEffect(() => {
    api<{ name: string }[]>("/categories")
      .then((rows) => setCategories(["Todas", ...rows.map((r) => r.name)]))
      .catch(() => {});
  }, []);

  const activeFilterCount =
    Number(filters.category !== "Todas") +
    Number(filters.minPrice !== "") +
    Number(filters.maxPrice !== "") +
    filters.sizes.length +
    filters.colors.length;

  function closeFilterDialog() {
    setFilterDialogOpen(false);
    window.requestAnimationFrame(() =>
      document.getElementById("catalog-filter-trigger")?.focus()
    );
  }

  return (
    <section
      aria-labelledby="catalog-title"
      aria-busy={loading}
      className="store-catalog w-full scroll-mt-24 py-14 sm:py-20 lg:py-24"
      id="catalogo"
    >
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4 sm:mb-9">
        <div>
          <p className="text-muted mb-2 text-xs font-semibold tracking-[0.14em] uppercase">
            Lowkey Saints / Selección
          </p>
          <h2
            className="font-display text-4xl leading-none font-bold tracking-[0.04em] uppercase sm:text-5xl"
            id="catalog-title"
          >
            Piezas esenciales
          </h2>
        </div>
        <p className="text-muted hidden max-w-xs text-right text-sm leading-6 md:block">
          Una selección para todos los días, sin perder tu propia frecuencia.
        </p>
      </div>

      <CatalogToolbar
        activeFilterCount={activeFilterCount}
        onFilter={() => setFilterDialogOpen(true)}
        onSortChange={(value) => {
          setSortOrder(value);
          setPage(1);
        }}
        productCount={total}
        sortOrder={sortOrder}
      />
      {loading ? (
        <ProductGridSkeleton />
      ) : error ? (
        <div
          className="flex flex-col items-center gap-3 py-16 text-center"
          role="alert"
        >
          <p className="font-display text-2xl font-bold tracking-[0.04em] uppercase">
            No pudimos cargar el catálogo
          </p>
          <p className="text-muted max-w-sm text-sm leading-6">
            Revisa tu conexión e inténtalo de nuevo.
            <span className="mt-1 block text-xs">{error}</span>
          </p>
          <StoreAction
            className="mt-2"
            onClick={() => setReloadKey((key) => key + 1)}
            variant="secondary"
          >
            Reintentar
          </StoreAction>
        </div>
      ) : (
        <ProductGrid
          onClearFilters={
            activeFilterCount > 0
              ? () => {
                  resetFilters();
                  setPage(1);
                }
              : undefined
          }
          products={products}
        />
      )}
      {pages > 1 && !error && (
        <nav
          aria-label="Paginación del catálogo"
          className="mt-10 flex items-center justify-center gap-2 sm:gap-5"
        >
          <StoreAction
            className="px-4 sm:px-[1.3rem]"
            variant="secondary"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => p - 1)}
          >
            Anterior
          </StoreAction>
          <span className="text-muted min-w-16 text-center text-sm tabular-nums">
            <span className="text-ink font-semibold">{page}</span> de {pages}
          </span>
          <StoreAction
            className="px-4 sm:px-[1.3rem]"
            variant="secondary"
            disabled={page >= pages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Siguiente
          </StoreAction>
        </nav>
      )}
      {filterDialogOpen && (
        <CatalogFilterDialog
          categories={categories}
          filters={filters}
          onApply={(nextFilters) => {
            setFilters(nextFilters);
            setPage(1);
            closeFilterDialog();
          }}
          onClose={closeFilterDialog}
          products={products}
        />
      )}
    </section>
  );
}
