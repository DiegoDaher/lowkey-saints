import type { Metadata } from "next";
import { Suspense } from "react";
import CatalogSection from "@/components/catalog/CatalogSection";
import ProductGridSkeleton from "@/components/catalog/ProductGridSkeleton";

export const metadata: Metadata = {
  title: "Catálogo — Lowkey Saints",
  description:
    "Explora toda la colección de Lowkey Saints: hoodies, tops, pantalones y accesorios. Filtra por categoría, talla, color y precio.",
};

/** Mismo marco que el catálogo, para que la página no salte al cargar. */
function CatalogFallback() {
  return (
    <section className="store-catalog w-full pt-8 pb-14 sm:pt-12 sm:pb-20">
      <div className="mb-7 sm:mb-9">
        <p className="text-muted mb-2 text-xs font-semibold tracking-[0.14em] uppercase">
          Lowkey Saints / Catálogo
        </p>
        <h1 className="font-display text-4xl leading-none font-bold tracking-[0.04em] uppercase sm:text-5xl">
          Toda la colección
        </h1>
      </div>
      <div className="store-toolbar border-line h-[4.6rem] border-y" />
      <ProductGridSkeleton />
    </section>
  );
}

export default function CatalogPage() {
  return (
    <main className="store-catalog-page">
      <Suspense fallback={<CatalogFallback />}>
        <CatalogSection />
      </Suspense>
    </main>
  );
}
