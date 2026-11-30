import { HoodieThinIcon } from "@/components/icons/PhosphorThin";

/** Same frame as ProductCard so the grid does not shift when data arrives. */
export function ProductCardSkeleton() {
  return (
    <div className="product-card store-product-card catalog-skeleton min-w-0">
      <div className="store-card-media catalog-skeleton__media relative flex aspect-[4/5] items-center justify-center overflow-hidden">
        <HoodieThinIcon className="catalog-skeleton__icon h-auto w-[34%]" />
      </div>
      <div className="pt-3 sm:pt-4">
        <span className="catalog-skeleton__line block h-4 w-4/5" />
        <span className="catalog-skeleton__line mt-2 block h-3 w-1/3" />
        <span className="mt-3 flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="catalog-skeleton__line size-3 rounded-full"
            />
          ))}
        </span>
      </div>
    </div>
  );
}

export default function ProductGridSkeleton({
  count = 8,
  label = "Cargando productos…",
}: {
  count?: number;
  label?: string;
}) {
  return (
    <div role="status" className="catalog-skeleton-grid">
      <span className="sr-only">{label}</span>
      <div
        aria-hidden="true"
        className="mt-5 grid grid-cols-2 gap-x-3 gap-y-8 sm:mt-7 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-10 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-12"
      >
        {Array.from({ length: count }, (_, i) => (
          <ProductCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
