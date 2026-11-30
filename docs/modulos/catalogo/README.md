# Landing y catálogo

> Módulo 1 · Prefijo de tickets **CAT**

Página de inicio de la tienda: hero editorial, catálogo con cuadrícula, vista rápida, filtros, orden y paginación, y las páginas de ayuda del footer (envíos, preguntas frecuentes y contacto).

## Documentación del módulo

| Funcionalidad                                 | Qué cubre                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------ |
| [Landing y diseño](./landing-y-diseno.md)     | Hero, tokens visuales, cuadrícula, tarjetas, vista rápida, footer y páginas de ayuda |
| [Modelo de tarjetas](./modelo-de-tarjetas.md) | Proyección `catalogCardSelect`, `CatalogCardProduct`, mapeo a `Product`, índices     |
| [Filtros y búsqueda](./filtros-y-busqueda.md) | `CatalogFilterProvider`, diálogo de filtros, `GET /v1/products`, caso de uso         |

## Rutas

| Ruta                    | Acceso  | Documento                                                           |
| ----------------------- | ------- | ------------------------------------------------------------------- |
| `/`                     | Público | [Landing y diseño](./landing-y-diseno.md)                           |
| `/envios`               | Público | [Landing y diseño](./landing-y-diseno.md#footer-y-páginas-de-ayuda) |
| `/preguntas-frecuentes` | Público | [Landing y diseño](./landing-y-diseno.md#footer-y-páginas-de-ayuda) |
| `/contacto`             | Público | [Landing y diseño](./landing-y-diseno.md#footer-y-páginas-de-ayuda) |

API (pública): `GET /v1/products` y `GET /v1/categories`. La ficha `/productos/[slug]` pertenece al módulo [Ficha de producto](../ficha-producto/README.md).

## Mapa de código

```text
src/app/(store)/page.tsx                 # landing (Server Component)
src/app/(store)/{envios,preguntas-frecuentes,contacto}/page.tsx
src/components/StoreShell.tsx            # marco de la tienda y CatalogFilterProvider
src/components/{AnnouncementBar,Header,Footer,Logo}.tsx
src/components/sections/{Hero,InfoPage}.tsx
src/components/catalog/                  # sección, filtros, cuadrícula, tarjeta, vista rápida
src/lib/catalog-product.ts               # CatalogCardProduct → Product
src/lib/store-contact.ts                 # contacto y puntos de entrega
src/types/product.ts                     # tipo de presentación Product
src/data/catalog-image-*.json            # marcos y originales de las fotos
supabase/functions/_shared/catalog/      # dominio, caso de uso y repositorio Prisma
supabase/functions/_shared/contracts.ts  # catalogQuery, CatalogCardProduct
```

`src/modules/catalog/` solo contiene los componentes de la ficha (`ui/components/VariantSelector.tsx`, `StockAlertBadge.tsx`), documentados en [Ficha de producto](../ficha-producto/README.md).

## Trazabilidad de tickets

| Ticket | Alcance                            | Documento                                     | Estado                                          |
| ------ | ---------------------------------- | --------------------------------------------- | ----------------------------------------------- |
| CAT-01 | Hero editorial y maquetado general | [Landing y diseño](./landing-y-diseno.md)     | Implementado                                    |
| CAT-02 | Cuadrícula y tarjetas de producto  | [Landing y diseño](./landing-y-diseno.md)     | Implementado; skeleton con íconos Phosphor Thin |
| CAT-03 | Modelo de datos para tarjetas      | [Modelo de tarjetas](./modelo-de-tarjetas.md) | Implementado en `_shared/catalog`               |
| CAT-04 | Filtros por categoría (interfaz)   | [Filtros y búsqueda](./filtros-y-busqueda.md) | Parcial: sin sincronización con la URL          |
| CAT-05 | Filtros y búsqueda (API)           | [Filtros y búsqueda](./filtros-y-busqueda.md) | Implementado en la Edge Function `api`          |

Checklist original:

- [x] El hero carga las imágenes con `next/image` (la primera precargada).
- [x] Las tarjetas alternan imagen sin salto de layout (marco 4:5 fijo; sin medición automática de CLS).
- [ ] Los filtros actualizan la URL sin recargar la página: no se actualiza la URL.
- [x] La consulta usa una proyección (`select`) y paginación con desempate estable.

## Verificación del módulo

```bash
npm run test:unit      # catalog-filters
npm run test:browser   # storefront, shop, loader
npm run lint
npm run check-types
```

No hay migraciones ni variables de entorno propias del módulo, salvo `WHATSAPP_PHONE`, que `/contacto` lee para la tarjeta de WhatsApp.
