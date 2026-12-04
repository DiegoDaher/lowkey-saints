"use client";

import { useEffect, useRef, useState } from "react";
import { ShoppingBag, X } from "lucide-react";
import ProductImage from "@/components/catalog/ProductImage";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatPrice } from "@/lib/format-price";
import { useCart } from "@/components/shop/CartProvider";
import StoreAction from "@/components/ui/StoreAction";
import { checkStock } from "@/modules/inventory/application/CheckStockUseCase";
import { cartLineFor } from "@/modules/orders/domain/cart";
import type { CatalogProduct } from "../../../supabase/functions/_shared/contracts";
import type { Product } from "@/types/product";

interface QuickViewModalProps {
  onClose: () => void;
  product: Product;
}

export default function QuickViewModal({
  onClose,
  product,
}: QuickViewModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cart = useCart();
  const [selectedImage, setSelectedImage] = useState(product.images.primary);
  const [selectedSize, setSelectedSize] = useState<string | undefined>();
  const [selectedColor, setSelectedColor] = useState<string | undefined>(
    product.colors?.[0]?.name
  );
  // Card data has no variant ids or stock per size/colour, so the full product
  // is fetched once the quick view opens.
  const [detail, setDetail] = useState<CatalogProduct | null>(null);
  const [detailError, setDetailError] = useState(false);
  const galleryImages = [
    product.images.primary,
    ...(product.images.gallery ?? []),
    ...(product.images.alternate ? [product.images.alternate] : []),
  ].filter((image, index, images) => images.indexOf(image) === index);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    dialog.showModal();

    return () => {
      if (dialog.open) dialog.close();
      root.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api<CatalogProduct>("/products/" + encodeURIComponent(product.slug), {
      signal: controller.signal,
    })
      .then((value) => {
        if (!controller.signal.aborted) setDetail(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setDetailError(true);
      });
    return () => controller.abort();
  }, [product.slug]);

  const variants = detail?.variants.filter((v) => !v.isArchived) ?? [];
  const inStock = (size: string, color = selectedColor) =>
    variants.some(
      (v) => v.size === size && (!color || v.color === color) && v.stock > 0
    );
  const variant = variants.find(
    (v) =>
      v.size === selectedSize && (!selectedColor || v.color === selectedColor)
  );
  const inCart =
    cart.items.find((line) => line.variantId === variant?.id)?.quantity ?? 0;
  const stock = checkStock(variant, 1, inCart);
  const needsSize = Boolean(product.sizes?.length) && !selectedSize;

  const ctaLabel = detailError
    ? "No disponible"
    : !detail
      ? "Cargando tallas…"
      : needsSize
        ? "Elige una talla"
        : !stock.canPurchase
          ? (stock.label ?? "Agotado")
          : "Agregar a la bolsa";

  function addToCart() {
    if (!detail || !variant || !stock.canPurchase) return;
    // Close first so the side cart is not opened underneath this modal.
    onClose();
    cart.add(cartLineFor(detail, variant, stock.available));
  }

  return (
    <dialog
      aria-labelledby="quick-view-title"
      className="quick-view-dialog bg-paper text-ink backdrop:bg-ink/55 fixed inset-x-0 bottom-0 m-0 max-h-[94svh] w-full max-w-none overflow-hidden p-0 md:inset-auto md:top-1/2 md:left-1/2 md:max-h-[88svh] md:w-[min(92vw,68rem)] md:-translate-x-1/2 md:-translate-y-1/2"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      ref={dialogRef}
    >
      <button
        aria-label="Cerrar vista rápida"
        className="store-icon bg-paper absolute top-3 right-3 z-20 flex size-11 items-center justify-center"
        onClick={onClose}
        type="button"
      >
        <X aria-hidden="true" size={22} strokeWidth={1.75} />
      </button>

      {/* Altura acotada al viewport: la imagen ocupa el espacio sobrante y la
          ficha es compacta, así ningún producto obliga a hacer scroll. */}
      <div className="flex max-h-[94svh] flex-col md:grid md:h-[min(88svh,40rem)] md:max-h-none md:grid-cols-2">
        <div className="flex shrink-0 flex-col p-4 pt-4 pb-0 md:min-h-0 md:p-6 md:pr-3">
          <div className="store-card-media relative h-[min(34svh,20rem)] overflow-hidden md:h-auto md:min-h-0 md:flex-1">
            <ProductImage
              alt={product.name}
              className="object-contain"
              sizes="(max-width: 767px) 100vw, 40vw"
              src={selectedImage}
            />
          </div>
          {galleryImages.length > 1 && (
            <div
              aria-label="Galería de producto"
              className="mt-2 flex shrink-0 justify-center gap-2 overflow-x-auto md:mt-3"
              role="group"
            >
              {galleryImages.map((image, index) => (
                <button
                  aria-label={`Ver imagen ${index + 1} de ${product.name}`}
                  aria-pressed={selectedImage === image}
                  className={`store-choice relative h-14 w-11 shrink-0 overflow-hidden border md:h-16 md:w-13 ${
                    selectedImage === image
                      ? "border-ink"
                      : "border-transparent"
                  }`}
                  key={image}
                  onClick={() => setSelectedImage(image)}
                  type="button"
                >
                  <ProductImage
                    alt=""
                    className="object-contain"
                    sizes="64px"
                    src={image}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex min-h-0 flex-col overflow-y-auto overscroll-contain p-5 pt-4 md:justify-center md:p-8 md:pl-5 lg:px-12">
          <p className="text-muted mb-1.5 pr-12 text-xs font-semibold tracking-[0.14em] uppercase md:mb-3 md:pr-0">
            {product.category}
          </p>
          <h2
            className="font-display line-clamp-2 text-2xl leading-tight font-bold tracking-[0.04em] uppercase md:text-4xl"
            id="quick-view-title"
          >
            {product.name}
          </h2>
          <div className="mt-2 flex items-baseline gap-3 tabular-nums md:mt-3">
            <span
              className={
                product.compareAtPrice && product.compareAtPrice > product.price
                  ? "text-sale font-semibold"
                  : "font-medium"
              }
            >
              {formatPrice(product.price)}
            </span>
            {product.compareAtPrice &&
              product.compareAtPrice > product.price && (
                <span className="text-muted text-sm line-through">
                  <span className="sr-only">Antes </span>
                  {formatPrice(product.compareAtPrice)}
                </span>
              )}
          </div>
          {product.description && (
            <p className="text-muted mt-3 line-clamp-2 text-sm leading-6 md:mt-5 md:line-clamp-3">
              {product.description}
            </p>
          )}

          {product.colors && product.colors.length > 0 && (
            <fieldset className="mt-4 md:mt-6">
              <legend className="mb-2 text-xs font-semibold tracking-[0.1em] uppercase">
                Color
                {selectedColor && (
                  <span className="text-muted ml-2 font-normal tracking-normal normal-case">
                    {selectedColor}
                  </span>
                )}
              </legend>
              <div className="flex flex-wrap gap-3">
                {product.colors.map((color) => (
                  <button
                    aria-label={color.name}
                    aria-pressed={selectedColor === color.name}
                    className={`store-choice store-swatch size-11 rounded-full border-2 ${
                      selectedColor === color.name
                        ? "border-ink outline-gold outline outline-1 outline-offset-2"
                        : "border-ink/15"
                    }`}
                    key={color.name}
                    onClick={() => {
                      setSelectedColor(color.name);
                      if (
                        detail &&
                        selectedSize &&
                        !inStock(selectedSize, color.name)
                      )
                        setSelectedSize(undefined);
                    }}
                    style={{ backgroundColor: color.hex }}
                    type="button"
                  />
                ))}
              </div>
            </fieldset>
          )}

          {product.sizes && product.sizes.length > 0 && (
            <fieldset className="mt-4 md:mt-6">
              <legend className="mb-2 text-xs font-semibold tracking-[0.1em] uppercase">
                Talla
                {selectedSize && (
                  <span className="text-muted ml-2 font-normal tracking-normal normal-case">
                    {selectedSize}
                  </span>
                )}
              </legend>
              <div className="flex flex-wrap gap-2">
                {product.sizes.map((size) => {
                  const unavailable = Boolean(detail) && !inStock(size);
                  return (
                    <button
                      aria-pressed={selectedSize === size}
                      className={`store-choice min-h-11 min-w-11 rounded-xl border px-3 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                        selectedSize === size
                          ? "border-ink bg-ink text-paper"
                          : "border-line"
                      } ${unavailable ? "line-through" : ""}`}
                      disabled={unavailable}
                      key={size}
                      onClick={() => setSelectedSize(size)}
                      type="button"
                    >
                      {size}
                      {unavailable && (
                        <span className="sr-only"> (agotada)</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {stock.status === "low" && variant && (
            <p className="text-sale mt-3 text-xs font-semibold" role="status">
              {stock.label}
            </p>
          )}

          <div className="mt-5 flex shrink-0 flex-col gap-1 md:mt-7">
            <StoreAction
              className="w-full"
              disabled={!detail || !variant || !stock.canPurchase}
              onClick={addToCart}
            >
              <span className="inline-flex items-center gap-2">
                <ShoppingBag aria-hidden="true" size={16} strokeWidth={1.75} />
                {ctaLabel}
              </span>
            </StoreAction>
            <Link
              className="store-link inline-flex min-h-11 items-center self-center text-center text-xs font-semibold tracking-[0.1em]"
              href={`/productos/${product.slug}`}
              onClick={onClose}
            >
              VER DETALLES
            </Link>
          </div>
        </div>
      </div>
    </dialog>
  );
}
