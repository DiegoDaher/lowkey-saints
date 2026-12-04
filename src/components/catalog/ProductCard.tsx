import ProductImage from "@/components/catalog/ProductImage";
import Link from "next/link";
import { Eye } from "lucide-react";
import { formatPrice } from "@/lib/format-price";
import type { Product } from "@/types/product";
interface ProductCardProps {
  onQuickView: (product: Product, trigger: HTMLButtonElement) => void;
  product: Product;
}

export function ProductCard({ onQuickView, product }: ProductCardProps) {
  const onSale = Boolean(
    product.compareAtPrice && product.compareAtPrice > product.price
  );
  const badge = product.badge ?? (onSale ? "Oferta" : undefined);

  return (
    <article className="product-card store-product-card min-w-0">
      <div className="store-card-media group relative aspect-[4/5] overflow-hidden">
        <Link
          aria-label={`Ver ${product.name}`}
          className="store-image-link absolute inset-0"
          href={`/productos/${product.slug}`}
        >
          <ProductImage
            unoptimized
            alt={product.name}
            className="product-card__primary store-product-image object-contain"
            sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw"
            src={product.images.primary}
          />
          {product.images.alternate && (
            <ProductImage
              unoptimized
              alt={`${product.name}, vista alternativa`}
              className="product-card__alternate store-product-image object-contain"
              sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw"
              src={product.images.alternate}
            />
          )}
        </Link>

        {badge && (
          <span
            className={`absolute top-2 left-2 z-10 rounded-full px-2.5 py-1 text-xs font-bold tracking-[0.06em] uppercase sm:top-3 sm:left-3 ${
              badge === "Oferta" ? "bg-sale text-paper" : "bg-paper text-ink"
            }`}
          >
            {badge}
          </span>
        )}

        <button
          aria-label={`Vista rápida de ${product.name}`}
          className="quick-view-trigger bg-paper/95 text-ink absolute right-2 bottom-2 z-10 inline-flex size-11 items-center justify-center gap-2 text-xs font-bold tracking-[0.06em] shadow-sm transition-[opacity,transform,background-color] duration-200 sm:right-3 sm:bottom-3 sm:h-auto sm:min-h-11 sm:w-auto sm:px-3"
          onClick={(event) => onQuickView(product, event.currentTarget)}
          type="button"
        >
          <Eye aria-hidden="true" size={16} strokeWidth={1.7} />
          <span className="hidden sm:inline">VISTA RÁPIDA</span>
        </button>
      </div>

      <div className="pt-3 sm:pt-4">
        <Link className="block" href={`/productos/${product.slug}`}>
          <h3 className="font-display line-clamp-2 min-h-11 text-base leading-5 font-semibold tracking-[0.04em] uppercase sm:text-lg">
            <span className="store-product-name store-link">
              {product.name}
            </span>
          </h3>
        </Link>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
          <span
            className={
              badge === "Agotado"
                ? "text-muted"
                : onSale
                  ? "text-sale font-semibold"
                  : "font-medium"
            }
          >
            {formatPrice(product.price)}
          </span>
          {onSale && product.compareAtPrice && (
            <span className="text-muted text-xs line-through">
              {formatPrice(product.compareAtPrice)}
            </span>
          )}
        </div>
        {product.colors && product.colors.length > 0 && (
          <ul
            aria-label={`Colores disponibles: ${product.colors.map((color) => color.name).join(", ")}`}
            className="mt-3 flex gap-1.5"
          >
            {product.colors.map((color) => (
              <li
                aria-label={color.name}
                className="border-ink/15 size-3 rounded-full border"
                key={color.name}
                style={{ backgroundColor: color.hex }}
                title={color.name}
              />
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}
