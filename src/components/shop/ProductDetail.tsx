"use client";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import Link from "next/link";
import { ChevronDown, Clock, MapPin, MessageCircle, Ruler } from "lucide-react";
import ProductImage from "@/components/catalog/ProductImage";
import { ProductCard } from "@/components/catalog/ProductCard";
import { catalogProduct } from "@/lib/catalog-product";
import ProductImageModal from "./ProductImageModal";
import type { CatalogProduct } from "../../../supabase/functions/_shared/contracts";
import { useCart } from "./CartProvider";
import { formatCents } from "@/lib/format-price";
import { cartLineFor, toCents } from "@/modules/orders/domain/cart";
import StoreAction from "@/components/ui/StoreAction";
import VariantSelector from "@/modules/catalog/ui/components/VariantSelector";
import StockAlertBadge from "@/modules/catalog/ui/components/StockAlertBadge";
import { checkStock } from "@/modules/inventory/application/CheckStockUseCase";
import RestockForm from "@/modules/restock/ui/RestockForm";
import { CATALOG_PATH, catalogHref } from "@/lib/catalog-url";
import { PICKUP_POINTS } from "@/lib/store-contact";
import {
  colorGallery,
  initialVariantId,
} from "@/modules/catalog/domain/variant-gallery";
import { swipeDirection, wrapIndex } from "./zoom";

const pickupList = new Intl.ListFormat("es", { type: "disjunction" }).format(
  PICKUP_POINTS.map((point) => point.name)
);

export default function ProductDetail({
  product: p,
}: {
  product: CatalogProduct;
}) {
  const variants = p.variants.filter((x) => !x.isArchived);
  const [variantId, setVariant] = useState(() => initialVariantId(variants));
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [ctaVisible, setCtaVisible] = useState(true);
  const ctaRef = useRef<HTMLDivElement>(null);
  const selectorRef = useRef<HTMLDivElement>(null);
  const sizeGuideRef = useRef<HTMLDetailsElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const cart = useCart();
  const v = variants.find((v) => v.id === variantId);
  // Photos of the chosen color first. The index belongs to a color, so
  // switching colors starts that color's gallery from its first photo.
  const gallery = colorGallery(p.images, v?.color);
  const [view, setView] = useState({ color: v?.color, index: 0 });
  const image =
    view.color === v?.color ? Math.min(view.index, gallery.length - 1) : 0;
  const shown = gallery[image];
  const setImage = (index: number) =>
    setView({ color: v?.color, index: wrapIndex(index, gallery.length) });
  const inCart = cart.items.find((i) => i.variantId === v?.id)?.quantity ?? 0;
  const stock = checkStock(v, 1, inCart);
  const purchasable = Boolean(v && stock.reason !== "out_of_stock");
  const category = p.categories[0]?.category.name;
  const categorySlug = p.categories[0]?.category.slug;
  const price = formatCents(toCents(p.salePrice));

  // The mobile buy bar shows while the main button is off screen. The bottom
  // margin hides the bar just before the button scrolls in, so it never covers it.
  useEffect(() => {
    const target = ctaRef.current;
    if (!target) return;
    const observer = new IntersectionObserver(
      ([entry]) => setCtaVisible(entry.isIntersecting),
      { rootMargin: "0px 0px 96px 0px" }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  function onMediaPointerDown(event: PointerEvent<HTMLButtonElement>) {
    swipeStart.current = { x: event.clientX, y: event.clientY };
    swiped.current = false;
  }

  function onMediaPointerUp(event: PointerEvent<HTMLButtonElement>) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || gallery.length < 2) return;
    const direction = swipeDirection(
      event.clientX - start.x,
      event.clientY - start.y
    );
    if (!direction) return;
    swiped.current = true; // the click that follows must not open the viewer
    setImage(image + direction);
  }

  function openSizeGuide() {
    const guide = sizeGuideRef.current;
    if (!guide) return;
    guide.open = true;
    guide.scrollIntoView({ behavior: "smooth", block: "start" });
    guide.querySelector("summary")?.focus({ preventScroll: true });
  }

  function chooseAnotherSize() {
    selectorRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
    selectorRef.current
      ?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
  }

  function addToCart() {
    if (!v || !checkStock(v, 1, inCart).canPurchase) return;
    cart.add(cartLineFor(p, v, stock.available));
    setMessage("Agregado a tu bolsa");
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pt-4 pb-28 sm:px-6 md:pb-16 lg:pt-8">
      <nav aria-label="Ruta de navegación" className="text-muted text-sm">
        <ol className="flex min-w-0 flex-wrap items-center gap-x-2">
          <li>
            <Link
              className="store-link inline-flex min-h-11 items-center"
              href={CATALOG_PATH}
            >
              Catálogo
            </Link>
          </li>
          {category && (
            <>
              <li aria-hidden="true">/</li>
              <li>
                <Link
                  className="store-link inline-flex min-h-11 items-center"
                  href={catalogHref({
                    category: categorySlug || category,
                  })}
                >
                  {category}
                </Link>
              </li>
            </>
          )}
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-ink max-w-[14rem] truncate">
            {p.name}
          </li>
        </ol>
      </nav>

      <div className="mt-4 grid gap-8 md:grid-cols-2 md:gap-12 lg:mt-6">
        <div className="min-w-0 md:sticky md:top-28 md:self-start">
          <div className="relative">
            <button
              onClick={() => {
                if (swiped.current) swiped.current = false;
                else setIsModalOpen(true);
              }}
              onPointerCancel={() => (swipeStart.current = null)}
              onPointerDown={onMediaPointerDown}
              onPointerUp={onMediaPointerUp}
              className="store-card-media relative aspect-[4/5] w-full cursor-zoom-in touch-pan-y overflow-hidden bg-[var(--store-surface)] transition-opacity select-none hover:opacity-90"
              aria-label="Ampliar imagen"
            >
              <ProductImage
                draggable={false}
                fetchPriority="high"
                loading="eager"
                className="object-contain"
                sizes="(max-width: 767px) 100vw, 50vw"
                src={shown?.url || "/images/hero-editorial.svg"}
                alt={shown?.alt || p.name}
              />
            </button>
            {gallery.length > 1 && (
              <p
                aria-hidden="true"
                className="pointer-events-none absolute right-3 bottom-3 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white tabular-nums md:hidden"
              >
                {image + 1} / {gallery.length}
              </p>
            )}
          </div>
          {gallery.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto p-1">
              {gallery.map((im, i) => (
                <button
                  aria-label={"Ver imagen " + (i + 1)}
                  aria-pressed={image === i}
                  key={im.id}
                  onClick={() => setImage(i)}
                  className="store-choice border-line relative h-20 w-16 shrink-0 overflow-hidden rounded-xl border bg-[var(--store-surface)]"
                >
                  <ProductImage
                    className="object-contain"
                    loading="eager"
                    sizes="64px"
                    src={im.url}
                    alt={im.alt}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <section className="min-w-0 space-y-6">
          <header className="space-y-3">
            {category && (
              <p className="text-muted text-xs font-semibold tracking-[0.14em] uppercase">
                {p.categories.map((c) => c.category.name).join(" / ")}
              </p>
            )}
            <h1 className="font-display text-4xl leading-none font-bold tracking-[0.02em] text-balance uppercase sm:text-5xl">
              {p.name}
            </h1>
            <p className="font-display text-2xl font-semibold tabular-nums">
              {price}
            </p>
          </header>
          {p.description && (
            <p className="text-muted leading-7">{p.description}</p>
          )}
          <div ref={selectorRef}>
            <VariantSelector
              variants={variants}
              selectedId={variantId}
              onSelect={(id) => {
                setVariant(id);
                setMessage("");
              }}
              sizeAside={
                p.measurements.length > 0 && (
                  <button
                    className="store-link text-muted inline-flex min-h-11 items-center gap-1.5 text-xs font-medium"
                    onClick={openSizeGuide}
                    type="button"
                  >
                    <Ruler aria-hidden="true" size={15} strokeWidth={1.6} />
                    Guía de tallas
                  </button>
                )
              }
            />
          </div>
          {v && <StockAlertBadge stock={stock} />}
          <div className="space-y-4" ref={ctaRef}>
            {v && purchasable ? (
              <div className="space-y-2">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-5">
                  <StoreAction
                    className="w-full sm:w-auto"
                    disabled={!stock.canPurchase}
                    onClick={addToCart}
                  >
                    Agregar a la bolsa
                  </StoreAction>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    className="store-link inline-flex min-h-11 items-center self-center sm:self-auto"
                    onClick={cart.openCart}
                  >
                    Ver bolsa
                  </button>
                </div>
                {inCart > 0 && (
                  <p className="text-muted text-sm">
                    Ya tienes {inCart} {inCart === 1 ? "pieza" : "piezas"} de
                    esta variante en tu bolsa.
                  </p>
                )}
              </div>
            ) : v ? (
              <>
                <StoreAction
                  className="w-full sm:w-auto"
                  disabled
                  aria-disabled
                >
                  Agregar a la bolsa
                </StoreAction>
                <RestockForm
                  key={v.id}
                  variantId={v.id}
                  variantLabel={`talla ${v.size} en ${v.color}`}
                />
                <p className="text-muted text-sm">
                  Selecciona otra talla o color para ver su disponibilidad.
                </p>
              </>
            ) : (
              <p className="text-muted">No hay variantes disponibles.</p>
            )}
          </div>
          <p
            className="store-status text-sm font-medium empty:hidden"
            role="status"
          >
            {message}
          </p>

          <ul className="border-line grid gap-4 rounded-2xl border bg-[var(--store-surface)] p-4 text-sm leading-6 sm:p-5">
            <li className="flex gap-3">
              <MapPin
                aria-hidden="true"
                className="text-gold-dark mt-0.5 shrink-0"
                size={18}
                strokeWidth={1.7}
              />
              <span>
                <strong className="font-semibold">Entrega en Durango</strong>
                <span className="text-muted">
                  {" "}
                  · {pickupList}.{" "}
                  <Link
                    className="store-link text-ink font-medium"
                    href="/envios"
                  >
                    Ver puntos
                  </Link>
                </span>
              </span>
            </li>
            <li className="flex gap-3">
              <MessageCircle
                aria-hidden="true"
                className="text-gold-dark mt-0.5 shrink-0"
                size={18}
                strokeWidth={1.7}
              />
              <span>
                <strong className="font-semibold">Pago por WhatsApp</strong>
                <span className="text-muted">
                  {" "}
                  · Coordinamos pago y entrega contigo al crear tu pedido.
                </span>
              </span>
            </li>
            <li className="flex gap-3">
              <Clock
                aria-hidden="true"
                className="text-gold-dark mt-0.5 shrink-0"
                size={18}
                strokeWidth={1.7}
              />
              <span>
                <strong className="font-semibold">Apartado por 24 horas</strong>
                <span className="text-muted">
                  {" "}
                  · Tus piezas quedan reservadas al crear el pedido.
                </span>
              </span>
            </li>
          </ul>

          <div className="border-line border-t">
            {p.materials && (
              <Disclosure title="Materiales">
                <p>{p.materials}</p>
              </Disclosure>
            )}
            {p.specifications && (
              <Disclosure title="Especificaciones">
                <p className="whitespace-pre-line">{p.specifications}</p>
              </Disclosure>
            )}
            {p.measurements.length > 0 && (
              <Disclosure
                detailsRef={sizeGuideRef}
                icon={<Ruler aria-hidden="true" size={18} strokeWidth={1.6} />}
                title="Guía de tallas · cm"
              >
                <div className="border-line overflow-x-auto rounded-xl border">
                  <table className="w-full min-w-[18rem] text-left text-sm tabular-nums">
                    <thead className="bg-bone text-ink text-xs tracking-[0.08em] uppercase">
                      <tr>
                        {["Talla", "Pecho", "Cintura", "Cadera"].map((x) => (
                          <th
                            className="px-4 py-3 font-semibold"
                            scope="col"
                            key={x}
                          >
                            {x}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {p.measurements.map((m) => (
                        <tr className="border-line border-t" key={m.size}>
                          <th
                            className="text-ink px-4 py-3 font-semibold"
                            scope="row"
                          >
                            {m.size}
                          </th>
                          <td className="px-4 py-3">{m.chestCm || "—"}</td>
                          <td className="px-4 py-3">{m.waistCm || "—"}</td>
                          <td className="px-4 py-3">{m.hipCm || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {p.modelHeightCm && (
                  <p className="mt-3">
                    Modelo: {p.modelHeightCm} cm · usa talla{" "}
                    {p.modelSize || "—"}
                  </p>
                )}
              </Disclosure>
            )}
          </div>
        </section>
      </div>

      {!!p.complements?.length && (
        <section className="mt-16 lg:mt-24" aria-labelledby="complements-title">
          <h2
            className="font-display text-3xl font-bold tracking-[0.04em] uppercase sm:text-4xl"
            id="complements-title"
          >
            Completa el look
          </h2>
          <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 lg:gap-x-6">
            {p.complements.map(({ complementary: c }) => (
              <ProductCard
                key={c.id}
                product={catalogProduct(c)}
                variant="compact"
              />
            ))}
          </div>
        </section>
      )}

      {/* Visual shortcut for touch screens. The main button above stays the
          accessible control, so this copy is hidden from assistive tech. */}
      {v && !ctaVisible && (
        <div aria-hidden="true" className="store-buy-bar md:hidden">
          <div className="min-w-0 flex-1">
            <p className="font-display truncate text-base leading-5 font-semibold uppercase">
              {p.name}
            </p>
            <p className="text-muted text-sm tabular-nums">
              {purchasable ? price : "Agotado"} · {v.size} · {v.color}
            </p>
          </div>
          {purchasable ? (
            <StoreAction
              className="shrink-0"
              disabled={!stock.canPurchase}
              onClick={addToCart}
              tabIndex={-1}
            >
              Agregar
            </StoreAction>
          ) : (
            <StoreAction
              className="shrink-0"
              onClick={chooseAnotherSize}
              tabIndex={-1}
              variant="secondary"
            >
              Elegir otra
            </StoreAction>
          )}
        </div>
      )}

      <ProductImageModal
        isOpen={isModalOpen}
        images={gallery}
        currentIndex={image}
        onClose={() => setIsModalOpen(false)}
        onImageChange={setImage}
      />
    </main>
  );
}

function Disclosure({
  title,
  icon,
  detailsRef,
  children,
}: {
  title: string;
  icon?: ReactNode;
  detailsRef?: RefObject<HTMLDetailsElement | null>;
  children: ReactNode;
}) {
  return (
    <details
      className="store-disclosure border-line scroll-mt-28 border-b"
      ref={detailsRef}
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
        <h2 className="font-display flex items-center gap-2 text-lg font-semibold tracking-[0.06em] uppercase">
          {icon}
          {title}
        </h2>
        <ChevronDown
          aria-hidden="true"
          className="store-disclosure__icon shrink-0"
          size={18}
        />
      </summary>
      <div className="text-muted pb-5 text-sm leading-7">{children}</div>
    </details>
  );
}
