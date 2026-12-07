# Landing y catálogo

> Módulo 1 · Prefijo de tickets **CAT**

Página de inicio de la tienda: hero editorial, catálogo con cuadrícula, vista rápida, filtros, orden y paginación, y las páginas de ayuda del footer (envíos, preguntas frecuentes y contacto).

## Documentación del módulo

| Funcionalidad                                 | Qué cubre                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------ |
| [Landing y diseño](./landing-y-diseno.md)     | Hero, tokens visuales, cuadrícula, tarjetas, vista rápida, footer y páginas de ayuda |
| [Modelo de tarjetas](./modelo-de-tarjetas.md) | Proyección `catalogCardSelect`, `CatalogCardProduct`, mapeo a `Product`, índices     |
| [Filtros y búsqueda](./filtros-y-busqueda.md) | `/catalogo`, estado en la URL, búsqueda, chips, facetas, `GET /v1/products`          |

## Rutas

| Ruta                    | Acceso  | Documento                                                           |
| ----------------------- | ------- | ------------------------------------------------------------------- |
| `/`                     | Público | [Landing y diseño](./landing-y-diseno.md)                           |
| `/catalogo`             | Público | [Filtros y búsqueda](./filtros-y-busqueda.md)                       |
| `/envios`               | Público | [Landing y diseño](./landing-y-diseno.md#footer-y-páginas-de-ayuda) |
| `/preguntas-frecuentes` | Público | [Landing y diseño](./landing-y-diseno.md#footer-y-páginas-de-ayuda) |
| `/contacto`             | Público | [Landing y diseño](./landing-y-diseno.md#footer-y-páginas-de-ayuda) |

API (pública): `GET /v1/products`, `GET /v1/catalog/facets` y `GET /v1/categories`. La ficha `/productos/[slug]` pertenece al módulo [Ficha de producto](../ficha-producto/README.md).

## Mapa de código

```text
src/app/(store)/page.tsx                 # landing (Server Component)
src/app/(store)/catalogo/page.tsx        # catálogo con estado en la URL
src/app/(store)/error.tsx                # error de la tienda
src/app/(store)/{envios,preguntas-frecuentes,contacto}/page.tsx
src/app/(store)/{cambios-y-devoluciones,aviso-de-privacidad}/page.tsx
src/app/{sitemap,robots}.ts, opengraph-image.tsx   # SEO
src/components/StoreShell.tsx            # marco de la tienda y «Saltar al contenido»
src/components/{Header,Footer,Logo,SearchDialog}.tsx
src/components/sections/                 # Hero, InfoPage y secciones del home
src/components/ui/Reveal.tsx             # aparición al hacer scroll
src/components/catalog/                  # sección, filtros, cuadrícula, tarjeta, vista rápida, hooks
src/lib/catalog-url.ts                   # URL del catálogo ⇄ estado ⇄ consulta API
src/lib/catalog-product.ts               # CatalogCardProduct → Product
src/lib/store-contact.ts                 # contacto y puntos de entrega
src/lib/site-url.ts                      # URL pública (SITE_URL)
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
| CAT-04 | Filtros por categoría (interfaz)   | [Filtros y búsqueda](./filtros-y-busqueda.md) | Implementado: estado en la URL, búsqueda, chips |
| CAT-05 | Filtros y búsqueda (API)           | [Filtros y búsqueda](./filtros-y-busqueda.md) | Implementado en la Edge Function `api`          |

Checklist original:

- [x] El hero carga las imágenes con `next/image` (la primera precargada).
- [x] Las tarjetas alternan imagen sin salto de layout (marco 4:5 fijo; sin medición automática de CLS).
- [x] Los filtros actualizan la URL sin recargar la página (`router.push` con `scroll: false`).
- [x] La consulta usa una proyección (`select`) y paginación con desempate estable.

## Verificación del módulo

```bash
npm run test:unit      # catalog-filters, catalog-url
npm run test:browser   # storefront, shop, loader
npm run lint
npm run check-types
```

No hay migraciones ni variables de entorno propias del módulo, salvo `WHATSAPP_PHONE`, que `/contacto` lee para la tarjeta de WhatsApp.
