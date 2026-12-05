type BrandLoaderProps = {
  /** screen: covers the viewport; section: fills a content area. */
  variant?: "screen" | "section";
  label?: string;
};

/** Branded loading state for route `loading.tsx` files. */
export default function BrandLoader({
  variant = "screen",
  label = "Cargando…",
}: BrandLoaderProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={`brand-loader brand-loader--${variant}`}
    >
      <div className="brand-loader__mark" aria-hidden="true">
        {/* Static, pre-optimized asset: skip the image optimizer while the server is busy. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt=""
          className="brand-loader__logo"
          decoding="async"
          fetchPriority="high"
          height={384}
          src="/brand/lowkey-saints-logo.webp"
          width={640}
        />
        <span className="brand-loader__shine" />
      </div>
      <span className="brand-loader__bar" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
