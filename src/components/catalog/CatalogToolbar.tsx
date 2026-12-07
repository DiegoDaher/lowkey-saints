import { SlidersHorizontal, X } from "lucide-react";
import StoreAction from "@/components/ui/StoreAction";
import type { CatalogSort } from "@/lib/catalog-url";

export interface ActiveFilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

interface CatalogToolbarProps {
  activeFilterCount: number;
  chips: ActiveFilterChip[];
  onClearAll: () => void;
  onFilter: () => void;
  onSortChange: (sortOrder: CatalogSort) => void;
  productCount: number;
  sortOrder: CatalogSort;
}

export default function CatalogToolbar({
  activeFilterCount,
  chips,
  onClearAll,
  onFilter,
  onSortChange,
  productCount,
  sortOrder,
}: CatalogToolbarProps) {
  return (
    <div className="store-toolbar border-line border-y py-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p aria-live="polite" className="text-muted text-xs sm:text-sm">
          {productCount} {productCount === 1 ? "producto" : "productos"}
        </p>

        <div className="flex flex-wrap items-center gap-3 sm:gap-6">
          <label className="text-muted flex items-center gap-2 text-xs sm:text-sm">
            <span className="hidden sm:inline">Ordenar por</span>
            <select
              aria-label="Ordenar productos"
              className="store-field store-select max-w-[11rem] text-xs font-medium focus-visible:outline-offset-2 sm:max-w-none sm:text-sm"
              onChange={(event) =>
                onSortChange(event.target.value as CatalogSort)
              }
              value={sortOrder}
            >
              <option value="recientes">Más recientes</option>
              <option value="precio-asc">Precio: menor a mayor</option>
              <option value="precio-desc">Precio: mayor a menor</option>
            </select>
          </label>
          <StoreAction
            aria-label={
              activeFilterCount > 0
                ? `Filtrar productos, ${activeFilterCount} filtros activos`
                : "Filtrar productos"
            }
            variant="secondary"
            className="px-3 sm:px-4"
            id="catalog-filter-trigger"
            onClick={onFilter}
            type="button"
          >
            <span className="inline-flex items-center gap-2">
              <SlidersHorizontal aria-hidden="true" size={15} />
              FILTRAR
              {activeFilterCount > 0 && (
                <span aria-hidden="true" className="font-bold">
                  {activeFilterCount}
                </span>
              )}
            </span>
          </StoreAction>
        </div>
      </div>

      {chips.length > 0 && (
        <ul
          aria-label="Filtros aplicados"
          className="mt-3 flex flex-wrap gap-2"
        >
          {chips.map((chip) => (
            <li key={chip.key}>
              <button
                aria-label={`Quitar filtro: ${chip.label}`}
                className="store-chip"
                onClick={chip.onRemove}
                type="button"
              >
                {chip.label}
                <X aria-hidden="true" size={14} />
              </button>
            </li>
          ))}
          {chips.length > 1 && (
            <li>
              <button
                className="store-link text-muted inline-flex min-h-9 items-center px-2 text-xs font-semibold tracking-[0.08em] uppercase"
                onClick={onClearAll}
                type="button"
              >
                Limpiar todo
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
