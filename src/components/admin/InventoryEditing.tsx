"use client";
import Image from "next/image";
import { PencilLine } from "lucide-react";
import type { CatalogProduct } from "../../../supabase/functions/_shared/contracts";
import { colorPhoto } from "@/modules/inventory/domain/color-photo";

/**
 * "Editando" indicator for the inventory sticky bar: photo, swatch and
 * product · color / size of the cell with focus. Not a live region: the
 * focused input already announces its label.
 */
export default function InventoryEditing({
  items,
  focused,
}: {
  items: CatalogProduct[];
  focused: { productId: string; variantId: string } | null;
}) {
  const product = focused && items.find((p) => p.id === focused.productId);
  const variant = product?.variants.find((v) => v.id === focused?.variantId);
  if (!product || !variant) return null;
  const photo = colorPhoto(product.images, variant.color);
  return (
    <p className="admin-inventory-editing">
      <span className="admin-inventory-editing__photo">
        {photo && (
          <Image unoptimized fill sizes="32px" src={photo.image.url} alt="" />
        )}
      </span>
      <span
        aria-hidden="true"
        className="size-4 shrink-0 rounded-full border border-black/10"
        style={{ backgroundColor: variant.colorHex }}
      />
      <span className="min-w-0 truncate">
        <PencilLine
          aria-hidden="true"
          size={16}
          strokeWidth={1.75}
          className="mr-1.5 inline align-[-3px] text-[var(--admin-muted)]"
        />
        Editando: <strong>{product.name}</strong> · {variant.color} /{" "}
        {variant.size}
      </span>
    </p>
  );
}
