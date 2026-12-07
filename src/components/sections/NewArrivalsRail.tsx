"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ProductCard } from "@/components/catalog/ProductCard";
import { ProductCardSkeleton } from "@/components/catalog/ProductGridSkeleton";
import QuickViewModal from "@/components/catalog/QuickViewModal";
import { useNewArrivals } from "@/components/sections/useNewArrivals";
import StoreAction from "@/components/ui/StoreAction";
import { catalogHref } from "@/lib/catalog-url";
import type { Product } from "@/types/product";

const RAIL_SIZE = 8;

/** Carrusel horizontal con lo más reciente; en desktop, una fila de 4. */
export default function NewArrivalsRail() {
  const arrivals = useNewArrivals();
  const [selected, setSelected] = useState<Product | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const railRef = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const updateEdges = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    setEdges({
      start: rail.scrollLeft <= 4,
      end: rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    updateEdges();
    const observer = new ResizeObserver(updateEdges);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [updateEdges, arrivals.status]);

  function scrollRail(direction: 1 | -1) {
    const rail = railRef.current;
    if (!rail) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    rail.scrollBy({
      left: direction * rail.clientWidth,
      behavior: reduce ? "auto" : "smooth",
    });
  }

  if (arrivals.status === "error") return null;

  const products =
    arrivals.status === "ready" ? arrivals.products.slice(0, RAIL_SIZE) : [];
  if (arrivals.status === "ready" && products.length === 0) return null;

  return (
    <section
      aria-labelledby="new-arrivals-title"
      className="store-home-section"
    >
      <div className="store-section-head">
        <div>
          <p className="store-eyebrow">Recién llegado</p>
          <h2
            className="store-section-title font-display"
            id="new-arrivals-title"
          >
            Lo nuevo
          </h2>
        </div>
        <div className="flex items-center gap-5">
          <Link
            className="store-link store-section-link"
            href={catalogHref({ sort: "recientes" })}
          >
            Ver todo
            <ArrowRight aria-hidden="true" size={16} />
          </Link>
          {!(edges.start && edges.end) && (
            <div className="store-rail-controls">
              <button
                aria-label="Productos anteriores"
                className="store-rail-button"
                disabled={edges.start}
                onClick={() => scrollRail(-1)}
                type="button"
              >
                <ArrowLeft aria-hidden="true" size={18} />
              </button>
              <button
                aria-label="Más productos"
                className="store-rail-button"
                disabled={edges.end}
                onClick={() => scrollRail(1)}
                type="button"
              >
                <ArrowRight aria-hidden="true" size={18} />
              </button>
            </div>
          )}
        </div>
      </div>

      <ul
        aria-busy={arrivals.status === "loading"}
        aria-label="Productos nuevos"
        className="store-rail"
        onScroll={updateEdges}
        ref={railRef}
      >
        {arrivals.status === "loading"
          ? Array.from({ length: 4 }, (_, i) => (
              <li aria-hidden="true" key={i}>
                <ProductCardSkeleton />
              </li>
            ))
          : products.map((product) => (
              <li key={product.id}>
                <ProductCard
                  onQuickView={(p, trigger) => {
                    triggerRef.current = trigger;
                    setSelected(p);
                  }}
                  product={product}
                />
              </li>
            ))}
      </ul>

      <div className="mt-8 flex justify-center sm:hidden">
        <StoreAction href={catalogHref()} variant="secondary">
          Ver toda la colección
        </StoreAction>
      </div>

      {selected && (
        <QuickViewModal
          onClose={() => {
            setSelected(null);
            window.requestAnimationFrame(() => triggerRef.current?.focus());
          }}
          product={selected}
        />
      )}
    </section>
  );
}
