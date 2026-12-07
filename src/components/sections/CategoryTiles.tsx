"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import ProductImage from "@/components/catalog/ProductImage";
import { useCategories } from "@/components/catalog/useCategories";
import { api } from "@/lib/api";
import { catalogProduct } from "@/lib/catalog-product";
import { catalogHref } from "@/lib/catalog-url";
import type { CatalogCardProduct } from "../../../supabase/functions/_shared/contracts";

const MAX_TILES = 4;
/** Cuántas categorías revisar para llenar los tiles con las que tienen piezas. */
const MAX_LOOKUPS = 8;
const MIN_TILES = 2;

/**
 * Accesos grandes por categoría, con la foto del producto más reciente de
 * cada una. Las categorías sin productos disponibles no se muestran, y la
 * sección se oculta si quedan menos de dos.
 */
export default function CategoryTiles() {
  const categories = useCategories();
  const candidates = categories.slice(0, MAX_LOOKUPS);
  const slugs = candidates.map((c) => c.slug).join("|");
  const [images, setImages] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!slugs) return;
    const controller = new AbortController();
    for (const slug of slugs.split("|")) {
      const query = new URLSearchParams({
        page: "1",
        sort: "recientes",
        category: slug,
      });
      api<{ items: CatalogCardProduct[] }>("/products?" + query, {
        signal: controller.signal,
      })
        .then(({ items }) => {
          const image = items[0] && catalogProduct(items[0]).images.primary;
          if (image) setImages((current) => ({ ...current, [slug]: image }));
        })
        .catch(() => {});
    }
    return () => controller.abort();
  }, [slugs]);

  const tiles = candidates
    .filter((category) => images[category.slug])
    .slice(0, MAX_TILES)
    .map((category) => ({ ...category, image: images[category.slug] }));

  if (tiles.length < MIN_TILES) return null;

  return (
    <section
      aria-labelledby="category-tiles-title"
      className="store-home-section"
    >
      <div className="store-section-head">
        <div>
          <p className="store-eyebrow">Encuentra lo tuyo</p>
          <h2
            className="store-section-title font-display"
            id="category-tiles-title"
          >
            Compra por categoría
          </h2>
        </div>
      </div>
      <ul className="store-category-tiles" data-count={tiles.length}>
        {tiles.map((tile, index) => (
          <li key={tile.slug}>
            <Link
              className="store-category-tile group"
              data-tone={index % 3}
              href={catalogHref({ category: tile.slug })}
            >
              <span aria-hidden="true" className="store-category-tile__art">
                <ProductImage
                  alt=""
                  className="object-contain"
                  sizes="(max-width: 639px) 50vw, 25vw"
                  src={tile.image}
                />
              </span>
              <span
                aria-hidden="true"
                className="store-category-tile__watermark font-display"
              >
                {tile.name}
              </span>
              <span className="store-category-tile__label font-display">
                {tile.name}
                <ArrowUpRight aria-hidden="true" size={20} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
