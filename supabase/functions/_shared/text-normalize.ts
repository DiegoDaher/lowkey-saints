/** Text rules shared by the admin forms and the product assistant. */
const stripAccents = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Dirección del producto: minúsculas, sin acentos, espacios → guiones. */
export function filterSlug(next: string): string {
  return stripAccents(next.toLowerCase())
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-/, "");
}

/** SKU: mayúsculas, números y guiones; espacios → guiones. */
export function filterSku(next: string): string {
  return stripAccents(next.toUpperCase())
    .replace(/[\s_]+/g, "-")
    .replace(/[^A-Z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-/, "");
}
