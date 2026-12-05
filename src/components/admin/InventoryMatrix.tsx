"use client";
import Image from "next/image";
import type { CatalogProduct } from "../../../supabase/functions/_shared/contracts";
import type { StockDraft } from "@/modules/inventory/domain/stock-draft";
import { colorPhoto } from "@/modules/inventory/domain/color-photo";
import { productColors } from "@/lib/catalog-product";
import {
  Archive,
  Grid2x2X,
  Image as ImageIcon,
  ImageOff,
  PencilLine,
} from "lucide-react";
import AdminBadge from "./AdminBadge";

type Variant = CatalogProduct["variants"][number];

/**
 * Stock editor for one product: one block per color with its base photo,
 * swatch and one stock input per size.
 */
export default function InventoryMatrix({
  product,
  draft,
  disabled,
  onChange,
  onFocusVariant,
}: {
  product: CatalogProduct;
  draft: StockDraft;
  disabled: boolean;
  onChange: (variant: Variant, value: string) => void;
  onFocusVariant?: (product: CatalogProduct, variant: Variant) => void;
}) {
  const sizes = [...new Set(product.variants.map((v) => v.size))];
  const colors = productColors(product.variants);
  const cells = new Map(
    product.variants.map((v) => [JSON.stringify([v.size, v.color]), v])
  );
  const full = Object.keys(draft).length >= 100;
  const value = (v: Variant) => draft[v.id]?.value ?? String(v.stock);
  const units = (list: Variant[]) =>
    list.reduce((sum, v) => sum + (Number(value(v)) || 0), 0);
  const changedIn = (list: Variant[]) => list.filter((v) => draft[v.id]).length;
  const cover = product.images[0];
  const totalChanged = changedIn(product.variants);
  return (
    <section className="admin-card" aria-labelledby={`inventory-${product.id}`}>
      <header className="admin-card__header">
        <div className="flex min-w-0 items-center gap-3">
          {cover ? (
            <Image
              unoptimized
              src={cover.url}
              alt=""
              width={48}
              height={60}
              className="h-15 w-12 shrink-0 rounded-md object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="grid h-15 w-12 shrink-0 place-items-center rounded-md bg-[var(--admin-surface-muted)] text-[var(--admin-muted)]"
            >
              <ImageOff size={16} strokeWidth={1.75} />
            </span>
          )}
          <div className="min-w-0">
            <h2 id={`inventory-${product.id}`} className="admin-card__title">
              {product.name}
            </h2>
            <p className="admin-card__meta tabular-nums">
              {units(product.variants)} uds · {colors.length}{" "}
              {colors.length === 1 ? "color" : "colores"} · {sizes.length}{" "}
              {sizes.length === 1 ? "talla" : "tallas"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {product.isArchived && (
            <AdminBadge tone="neutral" icon={Archive}>
              Archivado
            </AdminBadge>
          )}
          {totalChanged > 0 && (
            <AdminBadge tone="warning" icon={PencilLine}>
              {totalChanged} {totalChanged === 1 ? "modificada" : "modificadas"}
            </AdminBadge>
          )}
        </div>
      </header>
      {!sizes.length ? (
        <p className="flex items-center gap-2 text-[var(--admin-muted)]">
          <Grid2x2X aria-hidden="true" size={16} strokeWidth={1.75} />
          Sin variantes. Añádelas desde el catálogo.
        </p>
      ) : (
        <div className="admin-inventory-colors">
          {colors.map((color) => {
            const variants = product.variants.filter(
              (v) => v.color === color.name
            );
            const photo = colorPhoto(product.images, color.name);
            const changed = changedIn(variants);
            return (
              <fieldset
                key={color.name}
                className="admin-inventory-color"
                data-changed={changed > 0 || undefined}
              >
                <legend className="sr-only">
                  Existencias de {product.name}, color {color.name}
                </legend>
                <div className="admin-inventory-color__head">
                  <div className="admin-inventory-color__photo">
                    {photo ? (
                      <Image
                        unoptimized
                        fill
                        sizes="88px"
                        src={photo.image.url}
                        alt={photo.image.alt}
                      />
                    ) : (
                      <span className="grid place-items-center gap-1 text-[11px] text-[var(--admin-muted)]">
                        <ImageOff
                          aria-hidden="true"
                          size={16}
                          strokeWidth={1.75}
                        />
                        Sin foto
                      </span>
                    )}
                  </div>
                  <div className="grid min-w-0 content-start gap-1.5">
                    <p className="flex items-center gap-2 font-semibold">
                      <span
                        aria-hidden="true"
                        className="size-5 shrink-0 rounded-full border border-black/10"
                        style={{ backgroundColor: color.hex }}
                      />
                      <span className="truncate">{color.name}</span>
                    </p>
                    <p className="admin-card__meta tabular-nums">
                      {units(variants)} uds · {variants.length}{" "}
                      {variants.length === 1 ? "talla" : "tallas"}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {photo && !photo.exact && (
                        <AdminBadge tone="neutral" icon={ImageIcon}>
                          Foto general
                        </AdminBadge>
                      )}
                      {changed > 0 && (
                        <AdminBadge tone="warning" icon={PencilLine}>
                          {changed}{" "}
                          {changed === 1 ? "modificada" : "modificadas"}
                        </AdminBadge>
                      )}
                    </div>
                  </div>
                </div>
                <ul className="admin-inventory-color__sizes">
                  {sizes.map((size) => {
                    const variant = cells.get(
                      JSON.stringify([size, color.name])
                    );
                    if (!variant)
                      return (
                        <li key={size} className="admin-inventory-color__row">
                          <span className="font-medium">{size}</span>
                          <span
                            aria-label="Combinación inexistente"
                            className="text-[var(--admin-muted)]"
                          >
                            —
                          </span>
                        </li>
                      );
                    const isChanged = Boolean(draft[variant.id]);
                    return (
                      <li
                        key={size}
                        className="admin-inventory-color__row"
                        data-changed={isChanged || undefined}
                      >
                        <span aria-hidden="true" className="font-medium">
                          {size}
                        </span>
                        <input
                          aria-label={`${product.name}: ${size} / ${color.name}`}
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max="100000"
                          step="1"
                          value={value(variant)}
                          disabled={
                            disabled ||
                            product.isArchived ||
                            variant.isArchived ||
                            (!isChanged && full)
                          }
                          onFocus={() => onFocusVariant?.(product, variant)}
                          onChange={(e) => onChange(variant, e.target.value)}
                        />
                        <small className="flex flex-wrap items-center gap-1.5 text-[var(--admin-muted)]">
                          <span className="truncate">{variant.sku}</span>
                          {variant.isArchived ? (
                            <AdminBadge tone="neutral" icon={Archive}>
                              Archivada
                            </AdminBadge>
                          ) : isChanged ? (
                            <AdminBadge tone="warning" icon={PencilLine}>
                              Modificada
                            </AdminBadge>
                          ) : null}
                        </small>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            );
          })}
        </div>
      )}
    </section>
  );
}
