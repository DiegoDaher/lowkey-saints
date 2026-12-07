const line = "catalog-skeleton__line block";

/** Same layout as /bolsa: header, item rows and the summary card. */
export default function BagLoading() {
  return (
    <main
      className="catalog-skeleton mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14"
      role="status"
    >
      <span className="sr-only">Cargando tu bolsa…</span>
      <div aria-hidden="true">
        <div className="mb-8 space-y-3 sm:mb-10">
          <span className={`${line} h-3 w-28`} />
          <span className={`${line} h-10 w-56`} />
        </div>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-12">
          <div className="border-line divide-line divide-y border-y">
            {[0, 1].map((i) => (
              <div className="flex gap-4 py-5" key={i}>
                <span className="catalog-skeleton__line h-24 w-20 shrink-0 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <span className={`${line} h-4 w-1/2`} />
                  <span className={`${line} h-3 w-1/3`} />
                  <span className="catalog-skeleton__line mt-4 block h-10 w-32 rounded-full" />
                </div>
              </div>
            ))}
          </div>
          <span className="catalog-skeleton__line block h-96 rounded-3xl" />
        </div>
      </div>
    </main>
  );
}
