# Filtros y búsqueda

> Tickets: **CAT-04** (interfaz) y **CAT-05** (API) · Módulo: [Catálogo](./README.md) · API: `GET /v1/products`, `GET /v1/categories` · Acceso: público

Filtrado del catálogo por categoría, rango de precio, talla y color, con orden y paginación resueltos en la API.

> **Diferencias con la especificación original:**
>
> - CAT-05 vive en `supabase/functions/_shared/catalog/{domain,application,infra}` y se expone desde la Edge Function `api`, no en `src/modules/catalog/application/` ni en `src/app/api/v1/catalog/route.ts`.
> - CAT-04 no está en `src/modules/catalog/ui/components/CategoryFilters.tsx`: los filtros viven en `src/components/catalog/` (`CatalogFilterProvider`, `CatalogFilterDialog`, `CatalogToolbar`) y en el menú de `Header.tsx`.
> - **Los filtros no se sincronizan con la URL.** Se guardan en un contexto de React (`CatalogFilterProvider`), así que no se pueden compartir por enlace y se pierden al recargar. No se usa `useSearchParams` ni `nuqs`.

## Flujo de usuario

1. El menú del header (Inicio, Tops, Pantalones, Accesorios, Drops) llama a `setCategory`, que reinicia los demás filtros, y lleva a `/#catalogo`. «Inicio» y el CTA del hero limpian los filtros.
2. «Filtrar» abre `CatalogFilterDialog`: categoría (lista de `GET /v1/categories`), precio mínimo y máximo (valida que sean números ≥ 0 y que mín ≤ máx), tallas y colores. Las opciones de talla y color salen de los productos de la **página actual**, no de todo el catálogo.
3. El selector de orden de `CatalogToolbar` cambia el orden y vuelve a la página 1.
4. `CatalogSection` pide `GET /v1/products` cada vez que cambian filtros, página u orden (cancela la petición anterior con `AbortController`), y muestra el skeleton (`ProductGridSkeleton`), el error o la cuadrícula. Paginación con «Anterior / Siguiente».

## Contrato API

`GET /v1/products` (público, sin límite de peticiones: el rate limit solo aplica a métodos distintos de GET).

| Parámetro  | Validación (`catalogQuery` en `contracts.ts`)                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| `page`     | entero 1–10000, por defecto 1                                                                           |
| `category` | slug **o** nombre de la categoría; vacío se ignora                                                      |
| `q`        | búsqueda por nombre (`contains`, sin distinguir mayúsculas), máx. 100                                   |
| `min`      | precio mínimo; debe ser ≤ `max`                                                                         |
| `max`      | precio máximo                                                                                           |
| `size`     | repetible, hasta 10 valores                                                                             |
| `color`    | repetible, hasta 10 valores                                                                             |
| `sort`     | `recientes` (por defecto), `precio-asc`, `precio-desc`; `relevancia` se acepta y equivale a `recientes` |

Respuesta: `{ items, total, page, pages }` con 24 productos por página (`CATALOG_PAGE_SIZE`). Un parámetro inválido devuelve 400. Formato de los ítems: [Modelo de tarjetas](./modelo-de-tarjetas.md).

`GET /v1/categories`: todas las categorías ordenadas por nombre.

## Lógica (`GetCatalogFilteredUseCase.ts`)

- `catalogWhere`: siempre `isArchived: false` y al menos **una variante no archivada con `stock > 0`**, así que los productos agotados no aparecen en el catálogo (siguen accesibles por su URL `/productos/[slug]`, donde se puede pedir aviso de reposición). Añade categoría, `q`, rango de `salePrice` y, para talla/color, exige que **esa misma variante con stock** cumpla ambos.
- `catalogOrderBy`: `createdAt desc` o `salePrice asc/desc`, siempre con `id` como desempate para que la paginación sea estable.
- `domain/CatalogFilters.ts` define los tipos y la interfaz `ICatalogRepository`; la implementación es `PrismaCatalogRepository`.

## Código

```text
src/components/catalog/
  CatalogFilterProvider.tsx   # contexto: filters, setFilters, setCategory, resetFilters
  CatalogFilterDialog.tsx     # diálogo de filtros
  CatalogToolbar.tsx          # contador, botón de filtros y orden
  CatalogSection.tsx          # carga, paginación y estados
src/components/Header.tsx     # menú de categorías
supabase/functions/_shared/catalog/
  domain/CatalogFilters.ts
  application/GetCatalogFilteredUseCase.ts
  infra/PrismaCatalogRepository.ts
supabase/functions/_shared/contracts.ts   # catalogQuery, CatalogCardProduct
supabase/functions/api/handler.ts         # rutas /v1/products y /v1/categories
```

## Pruebas

- `tests/catalog-filters.test.ts`: validación de `catalogQuery`, combinación de filtros y exclusión de archivados en el caso de uso, y proyección de la tarjeta.
- `tests/integration.ts`: `GET /v1/products` contra la base de datos de prueba.

## Problemas conocidos

- «Relevancia» y «Más recientes» dan el mismo orden (`relevancia` equivale a `recientes` en la API). Hasta noviembre de 2026 la opción «Más recientes» enviaba `sort=novedades` y la API respondía 400; ya se corrigió a `recientes`.
- Las categorías del menú del header están fijas en el código (`Tops`, `Pantalones`, `Accesorios`, `Drops`); si en la base de datos no existe una categoría con ese nombre o slug, el filtro devuelve 0 productos.
- La API admite `q`, pero la interfaz todavía no tiene buscador.
- Pendiente de CAT-04: sincronizar los filtros con la URL para que el catálogo filtrado se pueda compartir.
