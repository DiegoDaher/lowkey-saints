import { filterSku, filterSlug } from "../../text-normalize.ts";

const trimDashes = (value: string) => value.replace(/^-+|-+$/g, "");

export function suggestSlug(name: string, max: number) {
  return trimDashes(filterSlug(name).slice(0, max));
}

/** First letters of each word: "Azul marino" → "AZUMAR". */
function initials(value: string, words: number, separator: string) {
  return filterSku(value)
    .split("-")
    .filter(Boolean)
    .slice(0, words)
    .map((word) => word.slice(0, 3))
    .join(separator);
}

/** "Hoodie Alo" → "LKS-HOO-ALO"; `attempt` > 1 tells apart a taken code. */
export function productCode(name: string, attempt = 1) {
  const base = initials(name, 3, "-") || "PRENDA";
  return `LKS-${base}${attempt > 1 ? `-${attempt}` : ""}`;
}

/** SKUs in the given order, without repeats inside the product. */
export function suggestSkus(
  code: string,
  variants: readonly { color: string; size: string }[]
) {
  const used = new Set<string>();
  return variants.map(({ color, size }) => {
    const base = [
      code,
      initials(color, 2, "") || "COL",
      trimDashes(filterSku(size)) || "UNI",
    ].join("-");
    let sku = base;
    for (let n = 2; used.has(sku); n++) sku = `${base}-${n}`;
    used.add(sku);
    return sku;
  });
}
