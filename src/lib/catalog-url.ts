/**
 * Estado del catálogo guardado en la URL (`/catalogo?...`), para que una vista
 * filtrada se pueda compartir, guardar y recuperar con el botón de regresar.
 *
 * Parámetros públicos (en español):
 *   categoria, q, min, max, talla (repetible), color (repetible), orden, pagina
 */

export const CATALOG_PATH = "/catalogo";

export const CATALOG_SORTS = [
  "recientes",
  "precio-asc",
  "precio-desc",
] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];

/** La API acepta hasta 10 tallas y 10 colores por consulta. */
const MAX_MULTI = 10;
const MAX_TEXT = 100;

export interface CatalogFilters {
  /** Slug (o nombre) de la categoría; vacío = todas. */
  category: string;
  minPrice: string;
  maxPrice: string;
  sizes: string[];
  colors: string[];
}

export interface CatalogState extends CatalogFilters {
  q: string;
  sort: CatalogSort;
  page: number;
}

export const emptyFilters: CatalogFilters = {
  category: "",
  minPrice: "",
  maxPrice: "",
  sizes: [],
  colors: [],
};

export const defaultCatalogState: CatalogState = {
  ...emptyFilters,
  q: "",
  sort: "recientes",
  page: 1,
};

interface ReadableParams {
  get(name: string): string | null;
  getAll(name: string): string[];
}

function text(value: string | null) {
  return (value ?? "").trim().slice(0, MAX_TEXT);
}

function price(value: string | null) {
  const trimmed = text(value);
  return /^\d+(\.\d{1,2})?$/.test(trimmed) ? trimmed : "";
}

function list(values: string[]) {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))]
    .map((v) => v.slice(0, 40))
    .slice(0, MAX_MULTI);
}

export function parseCatalogParams(params: ReadableParams): CatalogState {
  const sort = text(params.get("orden"));
  const page = Number(params.get("pagina"));
  let minPrice = price(params.get("min"));
  let maxPrice = price(params.get("max"));
  if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice))
    [minPrice, maxPrice] = [maxPrice, minPrice];
  return {
    category: text(params.get("categoria")),
    q: text(params.get("q")),
    minPrice,
    maxPrice,
    sizes: list(params.getAll("talla")),
    colors: list(params.getAll("color")),
    sort: (CATALOG_SORTS as readonly string[]).includes(sort)
      ? (sort as CatalogSort)
      : "recientes",
    page: Number.isInteger(page) && page >= 1 && page <= 10000 ? page : 1,
  };
}

/** Query string pública, sin `?`, omitiendo los valores por defecto. */
export function catalogSearch(state: Partial<CatalogState> = {}): string {
  const s = { ...defaultCatalogState, ...state };
  const params = new URLSearchParams();
  if (s.category) params.set("categoria", s.category);
  if (s.q.trim()) params.set("q", s.q.trim());
  if (s.minPrice) params.set("min", s.minPrice);
  if (s.maxPrice) params.set("max", s.maxPrice);
  s.sizes.forEach((v) => params.append("talla", v));
  s.colors.forEach((v) => params.append("color", v));
  if (s.sort !== "recientes") params.set("orden", s.sort);
  if (s.page > 1) params.set("pagina", String(s.page));
  return params.toString();
}

export function catalogHref(state: Partial<CatalogState> = {}): string {
  const search = catalogSearch(state);
  return search ? `${CATALOG_PATH}?${search}` : CATALOG_PATH;
}

/** Consulta para `GET /products` de la API. */
export function catalogApiQuery(state: CatalogState): URLSearchParams {
  const query = new URLSearchParams({
    page: String(state.page),
    sort: state.sort,
  });
  if (state.category) query.set("category", state.category);
  if (state.q) query.set("q", state.q);
  if (state.minPrice) query.set("min", state.minPrice);
  if (state.maxPrice) query.set("max", state.maxPrice);
  state.sizes.forEach((v) => query.append("size", v));
  state.colors.forEach((v) => query.append("color", v));
  return query;
}

export function countActiveFilters(filters: CatalogFilters): number {
  return (
    Number(filters.category !== "") +
    Number(filters.minPrice !== "") +
    Number(filters.maxPrice !== "") +
    filters.sizes.length +
    filters.colors.length
  );
}

/** Tallas en letras, internacionales y mexicanas (CH, G, EG…), de menor a mayor. */
const SIZE_RANK: Record<string, number> = {
  xxs: 0,
  xs: 1,
  ech: 1,
  xch: 1,
  s: 2,
  ch: 2,
  m: 3,
  l: 4,
  g: 4,
  xl: 5,
  eg: 5,
  xg: 5,
  xxl: 6,
  "2xl": 6,
  eeg: 6,
  xxg: 6,
  xxxl: 7,
  "3xl": 7,
  "4xl": 8,
  unitalla: 9,
};

/**
 * Ordena tallas como se compran: CH, M, G, EG… (o XS, S, M, L, XL…); las numéricas de menor a
 * mayor, y cualquier otra al final en orden alfabético.
 */
export function sortSizes(sizes: readonly string[]): string[] {
  const rank = (size: string) => {
    const key = size.trim().toLowerCase();
    const known = SIZE_RANK[key];
    if (known !== undefined) return [0, known] as const;
    const numeric = Number(key);
    if (Number.isFinite(numeric)) return [1, numeric] as const;
    return [2, 0] as const;
  };
  return [...new Set(sizes)].sort((a, b) => {
    const [ga, va] = rank(a);
    const [gb, vb] = rank(b);
    return ga - gb || va - vb || a.localeCompare(b, "es");
  });
}
