import ProductImage from "@/components/catalog/ProductImage";
import Link from "next/link";
import { Eye } from "lucide-react";
import { formatPrice } from "@/lib/format-price";
import type { Product } from "@/types/product";

interface ProductCardProps {
  product: Product;
  /** Omit for cards that only link to the product (e.g. "Completa el look"). */
  onQuickView?: (product: Product, trigger: HTMLButtonElement) => void;
  variant?: "default" | "compact";
  /** First visible row: load the photo right away (it is usually the LCP). */
  eager?: boolean;
}

const imageSizes = "(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw";

export function ProductCard({
  onQuickView,
  product,
  variant = "default",
  eager = false,
}: ProductCardProps) {
  const onSale = Boolean(
    product.compareAtPrice && product.compareAtPrice > product.price
  );
  const soldOut = product.badge === "Agotado";
  const discount =
    onSale && product.compareAtPrice
      ? Math.round((1 - product.price / product.compareAtPrice) * 100)
      : 0;
  const badge =
    product.badge ??
    (onSale ? (discount > 0 ? `-${discount}%` : "Oferta") : undefined);
  const href = `/productos/${product.slug}`;
  const compact = variant === "compact";

  return (
    <article
      className={`product-card store-product-card min-w-0 ${soldOut ? "product-card--sold-out" : ""}`}
    >
      <div className="store-card-media group relative aspect-[4/5] overflow-hidden">
        <Link
          aria-label={`Ver ${product.name}`}
          className="store-image-link absolute inset-0"
          href={href}
        >
          <ProductImage
            alt={product.name}
            className="product-card__primary store-product-image object-contain"
            fetchPriority={eager ? "high" : undefined}
            loading={eager ? "eager" : undefined}
            sizes={imageSizes}
            src={product.images.primary}
          />
          {product.images.alternate && (
            <ProductImage
              alt={`${product.name}, vista alternativa`}
              className="product-card__alternate store-product-image object-contain"
              sizes={imageSizes}
              src={product.images.alternate}
            />
          )}
        </Link>

        {badge && (
          <span
            className={`store-badge absolute top-2 left-2 z-10 sm:top-3 sm:left-3 ${
              soldOut
                ? "store-badge--sold-out"
                : onSale && !product.badge
                  ? "store-badge--sale"
                  : "store-badge--neutral"
            }`}
          >
            {badge === `-${discount}%` && (
              <span className="sr-only">Descuento de </span>
            )}
            {badge}
          </span>
        )}

        {onQuickView && !soldOut && (
          <button
            aria-label={`Vista rápida de ${product.name}`}
            className="quick-view-trigger bg-paper/95 text-ink absolute right-2 bottom-2 z-10 inline-flex size-11 items-center justify-center gap-2 text-xs font-bold tracking-[0.06em] shadow-sm transition-[opacity,transform,background-color] duration-200 sm:right-3 sm:bottom-3 sm:h-auto sm:min-h-11 sm:w-auto sm:px-3"
            onClick={(event) => onQuickView(product, event.currentTarget)}
            type="button"
          >
            <Eye aria-hidden="true" size={16} strokeWidth={1.75} />
            <span className="hidden sm:inline">VISTA RÁPIDA</span>
          </button>
        )}
      </div>

      <div className="pt-3 sm:pt-4">
        <Link className="block" href={href}>
          <h3 className="font-display line-clamp-2 min-h-11 text-base leading-5 font-semibold tracking-[0.04em] uppercase sm:text-lg">
            <span className="store-product-name store-link">
              {product.name}
            </span>
          </h3>
        </Link>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm tabular-nums">
          <span
            className={
              soldOut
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
              <span className="sr-only">Antes </span>
              {formatPrice(product.compareAtPrice)}
            </span>
          )}
        </p>
        {!compact && product.colors && product.colors.length > 0 && (
          <div className="mt-3">
            <span className="sr-only">Colores disponibles:</span>
            <ul className="flex gap-1.5" role="list">
              {product.colors.map((color) => (
                <li
                  className="border-ink/15 size-3 rounded-full border"
                  key={color.name}
                  style={{ backgroundColor: color.hex }}
                  title={color.name}
                >
                  <span className="sr-only">{color.name}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}
