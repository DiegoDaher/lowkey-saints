# Filtros y búsqueda

> Tickets: **CAT-04** (interfaz) y **CAT-05** (API) · Módulo: [Catálogo](./README.md) · Ruta: `/catalogo` · API: `GET /v1/products`, `GET /v1/catalog/facets`, `GET /v1/categories` · Acceso: público

Catálogo con su propia URL, filtros por categoría, rango de precio, talla y color, búsqueda por nombre, orden y paginación. Todo el estado vive en la URL, así que una vista filtrada se puede compartir, guardar y recuperar con el botón de regresar.

> **Diferencias con la especificación original:**
>
> - CAT-05 vive en `supabase/functions/_shared/catalog/{domain,application,infra}` y se expone desde la Edge Function `api`, no en `src/modules/catalog/application/` ni en `src/app/api/v1/catalog/route.ts`.
> - CAT-04 no está en `src/modules/catalog/ui/components/CategoryFilters.tsx`: vive en `src/components/catalog/` y en `src/lib/catalog-url.ts`. Usa `useSearchParams` + `router.push` de Next, sin `nuqs`.

## URL del catálogo

`src/lib/catalog-url.ts` traduce entre la URL pública (en español) y la consulta a la API. Los valores por defecto se omiten, así `/catalogo` es «toda la colección, lo más reciente, página 1».

| Parámetro URL | Ejemplo           | Parámetro API | Notas                                                                                                 |
| ------------- | ----------------- | ------------- | ----------------------------------------------------------------------------------------------------- |
| `categoria`   | `tops`            | `category`    | Slug (o nombre); la API acepta ambos                                                                  |
| `q`           | `hoodie`          | `q`           | Búsqueda por nombre; máx. 100 caracteres                                                              |
| `min` / `max` | `500` / `2500`    | `min` / `max` | Números con hasta 2 decimales; si vienen al revés se intercambian en lugar de que la API responda 400 |
| `talla`       | `talla=M&talla=G` | `size`        | Repetible, máx. 10                                                                                    |
| `color`       | `color=Negro`     | `color`       | Repetible, máx. 10                                                                                    |
| `orden`       | `precio-asc`      | `sort`        | `recientes` (por defecto), `precio-asc`, `precio-desc`                                                |
| `pagina`      | `2`               | `page`        | Entero ≥ 1                                                                                            |

Un valor inválido en la URL (orden desconocido, página negativa, precio no numérico) se ignora y se usa el valor por defecto: un enlace viejo o editado a mano nunca rompe la página.

## Flujo de usuario

1. **Entrada**: el header enlaza «Catálogo» (`/catalogo`) y una entrada por categoría (`/catalogo?categoria=<slug>`, máx. 4). El CTA del hero, las migas de pan del PDP, la bolsa vacía y la FAQ también llevan a `/catalogo`. El enlace activo del header se marca con `aria-current="page"` (solo si la URL no tiene otros filtros).
2. **Búsqueda**: el ícono de lupa del header (y el botón «Buscar productos» del menú móvil) abre `SearchDialog`: un campo de búsqueda y chips de categorías. Enviar lleva a `/catalogo?q=…` y el título pasa a «Resultados para “…”».
3. **Filtros**: «Filtrar» abre `CatalogFilterDialog` (categoría, precio, tallas y colores). Al aplicar, `useCatalogState().update` hace `router.push` con la nueva URL y vuelve a la página 1. Cada filtro aplicado aparece como **chip** bajo la barra (`CatalogToolbar`); el chip quita solo ese filtro, y «Limpiar todo» aparece con dos o más.
4. **Orden y páginas**: el selector de orden y «Anterior / Siguiente» también cambian la URL. Al cambiar de página, la vista se desplaza al inicio del catálogo (sin animación si el usuario pidió movimiento reducido).
5. `CatalogSection` pide `GET /v1/products` cada vez que cambia la consulta derivada de la URL (cancela la anterior con `AbortController`) y muestra el skeleton, el error (sin el mensaje técnico, con «Reintentar») o la cuadrícula.

Cada cambio agrega una entrada al historial: el botón de regresar vuelve al filtro anterior.

## Opciones de filtro (facetas)

Las tallas, colores y categorías que ofrece la interfaz salen de `GET /v1/catalog/facets`, que considera **todo el catálogo visible** (variante activa con stock de un producto no archivado), no solo la página actual. Así las opciones no desaparecen al filtrar o al cambiar de página.

- Las tallas se ordenan con `sortSizes`: CH, M, G, EG… (o XS, S, M, L, XL…), luego numéricas de menor a mayor, y al final el resto (p. ej. «Unitalla»).
- Las tallas y colores ya elegidos siempre aparecen, aunque ya no tengan stock, para que se puedan quitar.
- Las **categorías del header, del buscador, de los tiles del home y del diálogo** son solo las que tienen productos (`facets.categories`), así nunca se invita a una categoría vacía.
- **Respaldo**: si el endpoint no responde (por ejemplo, la Edge Function aún no se ha desplegado con esta versión), las opciones salen de los productos de la página actual y las categorías de `GET /v1/categories`, como antes.

`src/components/catalog/useCategories.ts` hace una sola petición de facetas y una de categorías por carga de página, compartidas por todos los componentes.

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

`GET /v1/catalog/facets`: `{ sizes: string[], colors: { name, hex }[], categories: { name, slug }[] }`. Usa `catalogFacetsWhere` (variantes) y `catalogFacetCategoriesWhere` (categorías con al menos un producto que pasaría `catalogWhere`).

`GET /v1/categories`: todas las categorías ordenadas por nombre.

## Lógica (`GetCatalogFilteredUseCase.ts`)

- `catalogWhere`: siempre `isArchived: false` y al menos **una variante no archivada con `stock > 0`**, así que los productos agotados no aparecen en el catálogo (siguen accesibles por su URL `/productos/[slug]`, donde se puede pedir aviso de reposición). Añade categoría, `q`, rango de `salePrice` y, para talla/color, exige que **esa misma variante con stock** cumpla ambos.
- `catalogOrderBy`: `createdAt desc` o `salePrice asc/desc`, siempre con `id` como desempate para que la paginación sea estable.
- `catalogFacets`: tallas y colores distintos (el primer hex visto gana) y las categorías con productos.
- `domain/CatalogFilters.ts` define los tipos y la interfaz `ICatalogRepository`; la implementación es `PrismaCatalogRepository`.

## Código

```text
src/app/(store)/catalogo/page.tsx  # página; Suspense alrededor de CatalogSection (usa useSearchParams)
src/lib/catalog-url.ts             # URL ⇄ estado ⇄ consulta API, sortSizes, countActiveFilters
src/components/catalog/
  useCatalogState.ts         # lee la URL y la cambia con router.push
  useCategories.ts           # facetas y categorías compartidas (una petición por página)
  CatalogSection.tsx         # carga, título, chips, paginación y estados
  CatalogToolbar.tsx         # contador, orden, botón de filtros y chips
  CatalogFilterDialog.tsx    # diálogo de filtros
src/components/SearchDialog.tsx    # buscador del header
src/components/Header.tsx          # categorías, búsqueda y menú móvil
supabase/functions/_shared/catalog/
  domain/CatalogFilters.ts
  application/GetCatalogFilteredUseCase.ts   # where, orderBy, facetas
  infra/PrismaCatalogRepository.ts
supabase/functions/_shared/contracts.ts   # catalogQuery, CatalogCardProduct
supabase/functions/api/handler.ts         # rutas /v1/products, /v1/catalog/facets y /v1/categories
```

## Pruebas

- `tests/catalog-url.test.ts`: ida y vuelta URL ⇄ estado, valores inválidos, rango invertido, nombres de la API, conteo de filtros y orden de tallas (incluidas CH/M/G/EG).
- `tests/catalog-filters.test.ts`: validación de `catalogQuery`, combinación de filtros, exclusión de archivados, proyección de la tarjeta y facetas.
- `tests/storefront.browser.spec.ts`: filtros en la URL, «regresar», chips, recarga, categorías del header, búsqueda y paginación a 375, 768 y 1440 px.
- `tests/integration.ts`: `GET /v1/products` contra la base de datos de prueba.

## Problemas conocidos

- La búsqueda solo compara el **nombre** del producto (`contains`); no busca en descripción ni tolera errores de escritura.
- El header muestra como máximo 4 categorías (las primeras con productos, en orden alfabético); el resto se encuentra en el diálogo de filtros y en el buscador.
- La página `/catalogo` se renderiza en el cliente: los buscadores ven el marco y el skeleton, no los productos.
