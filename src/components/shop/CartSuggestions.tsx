"use client";

import { ProductCard } from "@/components/catalog/ProductCard";
import { useNewArrivals } from "@/components/sections/useNewArrivals";

interface CartSuggestionsProps {
  title: string;
  /** Productos que ya están en la bolsa y no deben sugerirse. */
  excludeSlugs?: readonly string[];
  limit: number;
  /** Se llama al abrir una sugerencia (p. ej. para cerrar la bolsa lateral). */
  onNavigate?: () => void;
  className?: string;
  gridClassName?: string;
}

/**
 * Sugerencias para la bolsa: lo más reciente con existencias, sin repetir lo
 * que ya está en la bolsa. Comparte la petición con el home (`useNewArrivals`).
 * Sin datos, no muestra nada.
 */
export default function CartSuggestions({
  title,
  excludeSlugs = [],
  limit,
  onNavigate,
  className = "",
  gridClassName = "grid grid-cols-2 gap-x-3 gap-y-6",
}: CartSuggestionsProps) {
  const arrivals = useNewArrivals();
  if (arrivals.status !== "ready") return null;
  const products = arrivals.products
    .filter((p) => p.badge !== "Agotado" && !excludeSlugs.includes(p.slug))
    .slice(0, limit);
  if (products.length === 0) return null;

  return (
    <section aria-label={title} className={className}>
      <h3 className="font-display mb-4 text-xl font-bold tracking-[0.06em] uppercase">
        {title}
      </h3>
      <div
        className={gridClassName}
        onClickCapture={(event) => {
          if ((event.target as HTMLElement).closest("a")) onNavigate?.();
        }}
      >
        {products.map((product) => (
          <ProductCard key={product.id} product={product} variant="compact" />
        ))}
      </div>
    </section>
  );
}
