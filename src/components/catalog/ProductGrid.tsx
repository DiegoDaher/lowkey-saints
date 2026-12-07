"use client";

import { useRef, useState } from "react";
import QuickViewModal from "@/components/catalog/QuickViewModal";
import { ProductCard } from "@/components/catalog/ProductCard";
import { HoodieThinIcon } from "@/components/icons/PhosphorThin";
import StoreAction from "@/components/ui/StoreAction";
import type { Product } from "@/types/product";

/** Cards in the first row at the widest layout (4 columns). */
const EAGER_CARDS = 4;

interface ProductGridProps {
  products: Product[];
  /** When filters caused the empty result, offers a way back to everything. */
  onClearFilters?: () => void;
}

export default function ProductGrid({
  products,
  onClearFilters,
}: ProductGridProps) {
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  function openQuickView(product: Product, trigger: HTMLButtonElement) {
    triggerRef.current = trigger;
    setSelectedProduct(product);
  }

  function closeQuickView() {
    setSelectedProduct(null);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }

  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center sm:py-20">
        <HoodieThinIcon className="text-muted opacity-50" size={56} />
        <p className="font-display text-2xl font-bold tracking-[0.04em] uppercase">
          No hay productos disponibles
        </p>
        <p className="text-muted max-w-xs text-sm leading-6">
          {onClearFilters
            ? "Ninguna pieza coincide con estos filtros. Prueba con menos o vuelve a ver todo."
            : "Estamos preparando el próximo drop. Vuelve pronto."}
        </p>
        {onClearFilters && (
          <StoreAction onClick={onClearFilters} variant="secondary">
            Limpiar filtros
          </StoreAction>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-8 sm:mt-7 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-10 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-12">
        {products.map((product, index) => (
          <ProductCard
            eager={index < EAGER_CARDS}
            key={product.id}
            onQuickView={openQuickView}
            product={product}
          />
        ))}
      </div>
      {selectedProduct && (
        <QuickViewModal onClose={closeQuickView} product={selectedProduct} />
      )}
    </>
  );
}
