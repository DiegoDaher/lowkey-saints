# Modelo de tarjetas

> Ticket: **CAT-03** · Módulo: [Catálogo](./README.md) · API: `GET /v1/products` · Acceso: público

Consulta paginada de productos que devuelve solo los campos que necesita una tarjeta del catálogo.

> **Diferencia con la especificación original:** el repositorio no está en `src/modules/catalog/infra/` sino en `supabase/functions/_shared/catalog/infra/PrismaCatalogRepository.ts`, porque la web no importa Prisma (ver [Arquitectura](../../general/arquitectura.md)). No hay método `getPaginatedProducts`: la paginación la hace `GetCatalogFilteredUseCase` (ver [Filtros y búsqueda](./filtros-y-busqueda.md)).

## Proyección (`catalogCardSelect`)

`PrismaCatalogRepository.ts` selecciona:

- Producto: `id`, `name`, `slug`, `description`, `salePrice`, `isArchived`.
- `images`: como máximo **2** (principal y alternativa), ordenadas por `position`.
- `categories`: `id`, `name` y `slug` de cada categoría.
- `variants`: solo las no archivadas, con `size`, `color`, `colorHex` y `stock`, ordenadas por `sku`.

Quedan fuera los materiales, especificaciones, medidas, SKU, versiones y datos financieros. `findPage` ejecuta `findMany` y `count` en una sola `$transaction`.

## Contrato

- Tipo compartido: `CatalogCardProduct` en `supabase/functions/_shared/contracts.ts` (un `Pick` de `CatalogProduct` con variantes reducidas).
- Respuesta: `{ items: CatalogCardProduct[], total, page, pages }`.
- En la web, `src/lib/catalog-product.ts` (`catalogProduct`) lo convierte al tipo de presentación `Product` (`src/types/product.ts`):
  - `category`: la primera categoría o «Sin categoría».
  - `price`: `Number(salePrice)`; moneda fija `MXN`.
  - `images.primary`: la primera imagen o `/images/hero-editorial.svg` (ver [Landing y diseño](./landing-y-diseno.md#recursos)); `alternate`: la segunda.
  - `sizes` y `colors`: valores únicos de las variantes.
  - `badge`: «Agotado» si todas las variantes tienen stock 0. En la práctica `GET /v1/products` ya no devuelve productos agotados (ver [Filtros y búsqueda](./filtros-y-busqueda.md#lógica-getcatalogfilteredusecasets)), así que esta insignia solo aparece con datos de prueba o si el stock cambia entre la consulta y el render.

## Presentación (`ProductCard`)

`src/components/catalog/ProductCard.tsx` se usa en la grilla del catálogo y, con `variant="compact"`, en «Completa el look» de la ficha. En `compact` no hay vista rápida ni muestras de color; antes ese markup estaba duplicado en `ProductDetail.tsx`.

- **Insignias** (`.store-badge` en `store-interactions.css`): todas comparten forma, tamaño y mayúsculas.
  - `Nuevo` / `Drop` usan fondo claro con borde.
  - Las ofertas muestran el descuento real (`-NN%`, calculado con `compareAtPrice`) en color `sale`; para lectores de pantalla dice «Descuento de -NN%».
  - `Agotado` va en tinta sobre papel, con la imagen en gris y atenuada, sin botón de vista rápida.
- **Precio**: `tabular-nums`. El precio anterior lleva «Antes» oculto visualmente.
- **Colores**: lista con `role="list"` y el nombre de cada color en `sr-only`. No se usa `aria-label` en los `<li>`.
- **Vista rápida** (`QuickViewModal.tsx`): ver [Bolsa y side-cart](../ficha-producto/bolsa-y-side-cart.md#vista-rápida).

## Índices (`prisma/schema.prisma`)

- `Product`: `@@index([isArchived, createdAt, id])` y `@@index([isArchived, salePrice, id])`, que cubren los tres órdenes del catálogo.
- `ProductCategory`: `@@index([categoryId, productId])` para el filtro por categoría.

> La especificación pedía índices sobre `status` y `category`: el modelo usa `isArchived` en lugar de `status` y las categorías son una relación de muchos a muchos.

## Pruebas

`tests/catalog-filters.test.ts` → «card projection leaves out heavy and internal fields» comprueba que la proyección no incluye campos pesados ni internos.
