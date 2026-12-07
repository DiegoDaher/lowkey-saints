import type { ReactNode } from "react";

/** Bloque titulado de las páginas de políticas. */
export default function PolicySection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2
        className="font-display text-sm font-bold tracking-[0.14em] uppercase"
        id={id}
      >
        {title}
      </h2>
      <div className="text-muted space-y-3 leading-7 [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">
        {children}
      </div>
    </section>
  );
}
