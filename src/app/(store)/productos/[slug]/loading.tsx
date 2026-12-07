import { HoodieThinIcon } from "@/components/icons/PhosphorThin";

const line = "catalog-skeleton__line block";

/** Same layout as ProductDetail so nothing jumps when the product arrives. */
export default function ProductLoading() {
  return (
    <main
      className="catalog-skeleton mx-auto w-full max-w-6xl px-4 pt-4 pb-28 sm:px-6 md:pb-16 lg:pt-8"
      role="status"
    >
      <span className="sr-only">Cargando producto…</span>
      <div aria-hidden="true">
        <span className={`${line} mt-3 h-4 w-48`} />
        <div className="mt-8 grid gap-8 md:grid-cols-2 md:gap-12 lg:mt-10">
          <div className="min-w-0">
            <div className="store-card-media catalog-skeleton__media relative flex aspect-[4/5] items-center justify-center overflow-hidden">
              <HoodieThinIcon className="catalog-skeleton__icon h-auto w-[30%]" />
            </div>
            <div className="mt-3 flex gap-2 p-1">
              {[0, 1, 2].map((i) => (
                <span
                  className="catalog-skeleton__line h-20 w-16 rounded-xl"
                  key={i}
                />
              ))}
            </div>
          </div>
          <div className="min-w-0 space-y-6">
            <div className="space-y-3">
              <span className={`${line} h-3 w-24`} />
              <span className={`${line} h-10 w-4/5`} />
              <span className={`${line} h-7 w-28`} />
            </div>
            <div className="space-y-2">
              <span className={`${line} h-3 w-full`} />
              <span className={`${line} h-3 w-11/12`} />
              <span className={`${line} h-3 w-2/3`} />
            </div>
            {[4, 3].map((count, row) => (
              <div className="space-y-2" key={row}>
                <span className={`${line} h-3 w-16`} />
                <div className="flex gap-2">
                  {Array.from({ length: count }, (_, i) => (
                    <span
                      className="catalog-skeleton__line size-11 rounded-xl"
                      key={i}
                    />
                  ))}
                </div>
              </div>
            ))}
            <span className="catalog-skeleton__line block h-12 w-full rounded-full sm:w-56" />
            <span className="catalog-skeleton__line block h-36 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    </main>
  );
}
