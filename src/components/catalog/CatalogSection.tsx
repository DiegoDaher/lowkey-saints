"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { catalogProduct } from "@/lib/catalog-product";
import { formatPrice } from "@/lib/format-price";
import {
  catalogApiQuery,
  countActiveFilters,
  emptyFilters,
} from "@/lib/catalog-url";
import type { CatalogCardProduct } from "../../../supabase/functions/_shared/contracts";
import type { Product } from "@/types/product";
import CatalogFilterDialog from "@/components/catalog/CatalogFilterDialog";
import CatalogToolbar, {
  type ActiveFilterChip,
} from "@/components/catalog/CatalogToolbar";
import ProductGrid from "@/components/catalog/ProductGrid";
import ProductGridSkeleton from "@/components/catalog/ProductGridSkeleton";
import { useCatalogState } from "@/components/catalog/useCatalogState";
import {
  categoryLabel,
  useCatalogFacets,
  useCategories,
} from "@/components/catalog/useCategories";
import StoreAction from "@/components/ui/StoreAction";

export default function CatalogSection() {
  const { state, update } = useCatalogState();
  const categories = useCategories();
  const sectionRef = useRef<HTMLElement>(null);
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const facets = useCatalogFacets();
  const query = catalogApiQuery(state).toString();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      try {
        const result = await api<{
          items: CatalogCardProduct[];
          total: number;
          pages: number;
        }>("/products?" + query, { signal: controller.signal });
        setProducts(result.items.map(catalogProduct));
        setTotal(result.total);
        setPages(result.pages);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [query, reloadKey]);

  // Without the facets endpoint, fall back to what this page shows.
  const sizeOptions = facets?.sizes ?? [
    ...new Set(products.flatMap((p) => p.sizes ?? [])),
  ];
  const colorOptions = facets?.colors ?? [
    ...new Map(
      products.flatMap((p) => (p.colors ?? []).map((c) => [c.name, c]))
    ).values(),
  ];

  const activeFilterCount = countActiveFilters(state);
  const categoryName = state.category
    ? categoryLabel(categories, state.category)
    : "";

  const chips = useMemo<ActiveFilterChip[]>(() => {
    const list: ActiveFilterChip[] = [];
    if (state.q)
      list.push({
        key: "q",
        label: `“${state.q}”`,
        onRemove: () => update({ q: "" }),
      });
    if (state.category)
      list.push({
        key: "category",
        label: categoryName,
        onRemove: () => update({ category: "" }),
      });
    if (state.minPrice || state.maxPrice) {
      const min = state.minPrice && formatPrice(Number(state.minPrice));
      const max = state.maxPrice && formatPrice(Number(state.maxPrice));
      list.push({
        key: "price",
        label:
          min && max
            ? `${min} – ${max}`
            : min
              ? `Desde ${min}`
              : `Hasta ${max}`,
        onRemove: () => update({ minPrice: "", maxPrice: "" }),
      });
    }
    state.sizes.forEach((size) =>
      list.push({
        key: "size-" + size,
        label: `Talla ${size}`,
        onRemove: () =>
          update({ sizes: state.sizes.filter((value) => value !== size) }),
      })
    );
    state.colors.forEach((color) =>
      list.push({
        key: "color-" + color,
        label: color,
        onRemove: () =>
          update({ colors: state.colors.filter((value) => value !== color) }),
      })
    );
    return list;
  }, [state, categoryName, update]);

  function clearAll() {
    update({ ...emptyFilters, q: "" });
  }

  function goToPage(page: number) {
    update({ page });
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    sectionRef.current?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
  }

  function closeFilterDialog() {
    setFilterDialogOpen(false);
    window.requestAnimationFrame(() =>
      document.getElementById("catalog-filter-trigger")?.focus()
    );
  }

  const title = state.q
    ? `Resultados para “${state.q}”`
    : categoryName || "Toda la colección";

  return (
    <section
      aria-labelledby="catalog-title"
      aria-busy={loading}
      className="store-catalog w-full scroll-mt-24 pt-8 pb-14 sm:pt-12 sm:pb-20 lg:pb-24"
      id="catalogo"
      ref={sectionRef}
    >
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4 sm:mb-9">
        <div>
          <p className="text-muted mb-2 text-xs font-semibold tracking-[0.14em] uppercase">
            Lowkey Saints / Catálogo
          </p>
          <h1
            className="font-display text-4xl leading-none font-bold tracking-[0.04em] uppercase sm:text-5xl"
            id="catalog-title"
          >
            {title}
          </h1>
        </div>
        <p className="text-muted hidden max-w-xs text-right text-sm leading-6 md:block">
          Una selección para todos los días, sin perder tu propia frecuencia.
        </p>
      </div>

      <CatalogToolbar
        activeFilterCount={activeFilterCount}
        chips={chips}
        onClearAll={clearAll}
        onFilter={() => setFilterDialogOpen(true)}
        onSortChange={(sort) => update({ sort })}
        productCount={total}
        sortOrder={state.sort}
      />
      {loading ? (
        <ProductGridSkeleton />
      ) : failed ? (
        <div
          className="flex flex-col items-center gap-3 py-16 text-center"
          role="alert"
        >
          <p className="font-display text-2xl font-bold tracking-[0.04em] uppercase">
            No pudimos cargar el catálogo
          </p>
          <p className="text-muted max-w-sm text-sm leading-6">
            Revisa tu conexión e inténtalo de nuevo.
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
          onClearFilters={chips.length > 0 ? clearAll : undefined}
          products={products}
        />
      )}
      {pages > 1 && !failed && (
        <nav
          aria-label="Paginación del catálogo"
          className="mt-10 flex items-center justify-center gap-2 sm:gap-5"
        >
          <StoreAction
            className="px-4 sm:px-[1.3rem]"
            variant="secondary"
            disabled={state.page <= 1 || loading}
            onClick={() => goToPage(state.page - 1)}
          >
            Anterior
          </StoreAction>
          <span className="text-muted min-w-16 text-center text-sm tabular-nums">
            <span className="text-ink font-semibold">{state.page}</span> de{" "}
            {pages}
          </span>
          <StoreAction
            className="px-4 sm:px-[1.3rem]"
            variant="secondary"
            disabled={state.page >= pages || loading}
            onClick={() => goToPage(state.page + 1)}
          >
            Siguiente
          </StoreAction>
        </nav>
      )}
      {filterDialogOpen && (
        <CatalogFilterDialog
          categories={categories}
          colors={colorOptions}
          filters={state}
          onApply={({ category, minPrice, maxPrice, sizes, colors }) => {
            update({ category, minPrice, maxPrice, sizes, colors });
            closeFilterDialog();
          }}
          onClose={closeFilterDialog}
          sizes={sizeOptions}
        />
      )}
    </section>
  );
}
