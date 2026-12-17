import type {
  InitialVariant,
  ProductProposal,
} from "../../../supabase/functions/_shared/contracts";
import {
  productCode,
  suggestSkus,
} from "../../../supabase/functions/_shared/product-assistant/domain/ProductCodes";

/**
 * Variants captured while creating a product, grouped by color. Colors have a
 * stable key so photos keep pointing to them while the name is being edited.
 */
export type NewVariantSize = {
  key: string;
  size: string;
  /** Empty = use the suggested one. */
  sku: string;
  stock: string;
};
export type NewVariantColor = {
  key: string;
  name: string;
  hex: string;
  sizes: NewVariantSize[];
};

export const newSize = (size = ""): NewVariantSize => ({
  key: crypto.randomUUID(),
  size,
  sku: "",
  stock: "",
});
/** A new color repeats the sizes of the previous one, the usual case. */
export const newColor = (previous?: NewVariantColor): NewVariantColor => ({
  key: crypto.randomUUID(),
  name: "",
  hex: "#222222",
  sizes: previous?.sizes.length
    ? previous.sizes.map((s) => newSize(s.size))
    : [newSize()],
});

export function proposalColors(
  proposal: Pick<ProductProposal, "colors">
): NewVariantColor[] {
  return proposal.colors.map((c) => ({
    key: crypto.randomUUID(),
    name: c.name,
    hex: c.hex,
    sizes: c.sizes.map((s) => ({
      key: crypto.randomUUID(),
      size: s.size,
      sku: s.sku,
      stock: String(s.stock),
    })),
  }));
}

/** Suggested SKU of every size, by size key. */
export function skuSuggestions(name: string, colors: NewVariantColor[]) {
  const rows = colors.flatMap((c) =>
    c.sizes.map((s) => ({ key: s.key, color: c.name, size: s.size }))
  );
  const skus = suggestSkus(productCode(name), rows);
  return new Map(rows.map((row, i) => [row.key, skus[i]]));
}

/** Variants in the order shown, with a label per row for error messages. */
export function flattenVariants(name: string, colors: NewVariantColor[]) {
  const suggestions = skuSuggestions(name, colors);
  const variants: InitialVariant[] = [];
  const labels: string[] = [];
  for (const [i, color] of colors.entries())
    for (const [j, size] of color.sizes.entries()) {
      variants.push({
        size: size.size,
        color: color.name,
        colorHex: color.hex,
        sku: size.sku || suggestions.get(size.key)!,
        stock: Number(size.stock || 0),
      });
      labels.push(
        `${color.name.trim() || `Color ${i + 1}`} / ${size.size.trim() || `talla ${j + 1}`}`
      );
    }
  const empty = colors.findIndex((c) => !c.sizes.length);
  return {
    variants,
    labels,
    error:
      empty < 0
        ? null
        : `${colors[empty].name.trim() || `Color ${empty + 1}`}: agrega al menos una talla o quita el color.`,
  };
}
