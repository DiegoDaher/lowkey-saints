/**
 * Filtros de escritura para los formularios del admin. Reciben el valor que el
 * navegador propone y el valor anterior; si la entrada no es válida devuelven
 * el anterior, así la tecla (o el pegado) no tiene efecto.
 */

export interface DecimalOptions {
  /** Máximo de dígitos enteros. */
  intDigits: number;
  /** Máximo de decimales (0 = solo enteros). */
  decimals: number;
  /** Valor máximo permitido, si aplica. */
  max?: number;
}

/** Acepta parciales como "", "12", "12." y "12.5"; normaliza la coma a punto. */
export function filterDecimal(
  next: string,
  prev: string,
  { intDigits, decimals, max }: DecimalOptions
): string {
  const value = next.replace(",", ".").trim();
  if (value === "") return "";
  const pattern =
    decimals > 0
      ? new RegExp(`^\\d{0,${intDigits}}(\\.\\d{0,${decimals}})?$`)
      : new RegExp(`^\\d{0,${intDigits}}$`);
  if (!pattern.test(value)) return prev;
  if (max !== undefined && Number(value) > max) return prev;
  return value;
}

/** Solo dígitos, sin signo ni decimales, hasta `max`. */
export function filterInteger(
  next: string,
  prev: string,
  { max }: { max: number }
): string {
  const value = next.trim();
  if (value === "") return "";
  if (!/^\d+$/.test(value) || Number(value) > max) return prev;
  return value;
}

const stripAccents = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "");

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
