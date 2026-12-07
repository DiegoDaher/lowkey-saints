# Landing y diseño

> Tickets: **CAT-01** (hero y maquetado) y **CAT-02** (cuadrícula y tarjetas) · Módulo: [Catálogo](./README.md) · Ruta: `/` · Acceso: público

Página de inicio de la tienda: hero editorial, lo nuevo, categorías, bloque editorial y cómo comprar; el marco común de la tienda (header, búsqueda, footer) y las páginas de ayuda. El catálogo completo vive en `/catalogo` ([Filtros y búsqueda](./filtros-y-busqueda.md)).

> **Diferencias con la especificación original:** la ruta es `src/app/(store)/page.tsx`, no `(public)/page.tsx`. Los componentes viven en `src/components/catalog/` y `src/components/sections/`, no en `src/modules/catalog/ui/components/`.

## Estructura de la página

`src/app/(store)/page.tsx` (Server Component), en orden:

1. **Hero** (`src/components/sections/Hero.tsx`, cliente): recibe `collection`, `title`, `subtitle` y exactamente dos imágenes (`images: [HeroImage, HeroImage]`). La primera se precarga (`preload`) y la segunda se carga en modo `eager`. El CTA «VER COLECCIÓN» enlaza a `/catalogo`.
2. **Lo nuevo** (`NewArrivalsRail.tsx`, cliente): los 8 productos más recientes en un carrusel con _scroll snap_. En móvil se desliza (barra oculta) y abajo hay «Ver toda la colección»; desde `lg` muestra 4 por vista con flechas que se desactivan en los extremos. Reutiliza `ProductCard` y la vista rápida. Si la API falla o no hay productos, la sección no se muestra.
3. **Compra por categoría** (`CategoryTiles.tsx`, cliente): hasta 4 tiles con la foto del producto más reciente de cada categoría y su nombre como marca de agua. Solo categorías con productos; con menos de 2, la sección no se muestra.
4. **Bloque editorial** («Menos ruido. Más tú.»), ahora con CTA a `/catalogo` y enlace a Instagram.
5. **Cómo comprar** (`HowToBuy.tsx`, servidor): tres pasos sobre fondo `ink`, con CTA.

Las secciones 2 a 5 aparecen al entrar en pantalla con `Reveal` (`src/components/ui/Reveal.tsx`, `IntersectionObserver` + CSS); con movimiento reducido se ven desde el inicio. `useNewArrivals` comparte una sola petición de lo más reciente.

La tira de beneficios que iba entre el hero y «Lo nuevo» se quitó a pedido del negocio (diciembre de 2026): «Cómo comprar» ya explica el apartado y el pago por WhatsApp.

El layout `src/app/(store)/layout.tsx` monta `StoreShell`: enlace «Saltar al contenido» (primer elemento enfocable, visible al recibir foco, lleva a `#contenido`), `Header.tsx`, el contenido, `Footer.tsx` y la bolsa. `src/app/(store)/error.tsx` muestra «Algo salió mal» con «Reintentar» y «Ver catálogo», sin detalles técnicos.

### Header

- Las categorías llegan en el HTML inicial: `StoreShell` (servidor) las carga con `loadStoreCategories` (`src/lib/store-categories.ts`, facetas y, si no existen, `/categories`) con caché de 5 minutos, y las comparte con `StoreCategoriesProvider`. `useCategories` (header, búsqueda, catálogo y tiles) usa esas y solo las pide desde el navegador si el servidor no pudo. Así el header aparece completo de una vez y las páginas siguen siendo estáticas (se regeneran cada 5 minutos).

- Logo a `/`; categorías («Inicio», «Catálogo» y hasta 4 categorías con productos) que enlazan a `/catalogo?categoria=…`; lupa (abre `SearchDialog`) y bolsa.
- En móvil, el menú incluye un botón de búsqueda, las categorías, los enlaces de ayuda (Envíos, Preguntas frecuentes, Contacto) e Instagram. El logo queda centrado con dos íconos a cada lado.

En móvil, el título del hero va de 3.5 a 6rem y el collage es más bajo, para que «VER COLECCIÓN» quede arriba del pliegue. El título entra solo con desplazamiento (`store-rise`, nunca transparente), para no retrasar el LCP. La bajada y el botón sí hacen fade.

## SEO

- `src/lib/site-url.ts` (`siteUrl()`): URL pública desde `SITE_URL`, con `http://localhost:3000` de respaldo. La usan `metadataBase` en `src/app/layout.tsx`, el sitemap y robots.
- `src/app/opengraph-image.tsx`: imagen para compartir (1200×630) generada con `ImageResponse`: logo, «Viste tu esencia» y un bloque negro con la colección. Se genera una vez en el build. Usa el logo PNG ligero, no fotos grandes, para que generarla sea barato. La ficha de producto sobrescribe la imagen con la foto del producto.
- `src/app/robots.ts`: permite todo salvo `/admin`, `/140210`, `/bolsa` y `/baja`, y apunta al sitemap.
- `src/app/sitemap.ts`: páginas fijas, categorías (`/catalogo?categoria=…`) y todas las fichas, recorriendo `GET /v1/products` página por página (máximo 50). Se genera en cada petición (la API se llama con `no-store`), así siempre lista los productos actuales; si la API falla, devuelve solo las páginas fijas. Los productos no exponen fecha de modificación, así que no llevan `lastModified`.

## Tokens visuales

Definidos en `src/app/globals.css` con `@theme inline` de Tailwind CSS 4: `ink`, `paper`, `bone`, `line`, `muted`, `gold` (con `gold-dark` y `gold-soft`) y `sale`. Tipografías: `font-sans` (Inter), `font-display` (Barlow Condensed) y `font-script` (Kaushan Script). El dorado se reserva para acentos; el anillo de foco global usa `gold-dark` (el `gold` da ~2.2:1 sobre blanco, por debajo del 3:1 que pide WCAG para elementos no textuales). Los textos pequeños usan tonos con contraste suficiente sobre fondos claros.

Reglas de pulido de la tienda:

- **Texto mínimo de 12 px** (`text-xs`/`0.75rem`). Los eyebrows en mayúsculas usan un tracking de 0.1 a 0.14em. Solo el contador de la bolsa del header es más pequeño.
- **Radios**: tokens en `:root` de `globals.css`, usados por todo `store-interactions.css`: `--store-radius-sm` (0.9rem, controles pequeños), `-md` (1.5rem, tarjetas y superficies), `-lg` (2rem, paneles), `-xl` (2.5rem, bloques grandes) y `-pill` (999px, acciones, selects e inputs). Se llaman `--store-radius-*` y no `--radius-*` para no cambiar las utilidades `rounded-*` de Tailwind. En TSX se siguen usando `rounded-full` y `rounded-xl`.
- **Superficies**: `--store-surface` para fondos claros de tarjetas y `--store-card-shadow` para la sombra de tarjetas. Los componentes de la tienda no usan colores hex sueltos.
- **Inputs de 16 px en móvil** (`text-base sm:text-sm`), para que iOS no haga zoom al enfocar.
- **Oferta**: el precio vigente va en `text-sale` y en negrita, y el anterior tachado en `text-muted`. La insignia «Oferta» es roja; las demás, blancas. Los estilos de interacción de la tienda están en `src/app/store-interactions.css`.

### Desplegables y animaciones

Todos los desplegables de la tienda comparten superficie (`--store-surface`, borde `--store-surface-line`, sombra `--store-overlay-shadow`) y duraciones (`--store-pop` 180 ms para listas, `--store-sheet` 260 ms para hojas y diálogos), definidas en `:root` de `globals.css`. Son solo CSS; no añaden JS.

- **Selects** (`.store-select`: orden del catálogo y categoría en filtros): pastilla con chevrón dorado. En navegadores con `appearance: base-select` (Chrome/Edge) la lista abierta usa la superficie de la marca, hover `gold-soft` y la opción elegida en `gold-dark`, con entrada fade + desplazamiento. En los demás se ve la lista nativa del sistema, con el control cerrado igual de estilizado. Lightning CSS no acepta `::picker(select):popover-open`; usar `.store-select:open::picker(select)`.
- **Diálogos** (`.quick-view-dialog`: filtros y vista rápida): hoja inferior que sube en móvil y ventana que aparece con fade + escala desde `md`; backdrop con fade.
- **Menú móvil** (`.store-menu-panel` en `Header.tsx`): misma superficie translúcida del header, cae y escalona sus enlaces con `--item-index`.
- **Acordeones** (`.store-disclosure` en FAQ): el contenido se despliega con `::details-content` + `interpolate-size`; donde no hay soporte, abre sin animación.
- Todo se desactiva con `prefers-reduced-motion`. El admin conserva sus estilos.

## Cuadrícula y tarjetas

- `ProductGridSkeleton.tsx`: estado de carga del catálogo. Ocho tarjetas fantasma con el mismo marco que `ProductCard` (evita saltos de layout), brillo animado (`catalog-shimmer` en `globals.css`, desactivado con `prefers-reduced-motion`) y el ícono `HoodieThinIcon` al centro. Se anuncia como `role="status"` con el texto «Cargando productos…».
- `src/app/(store)/productos/[slug]/loading.tsx` y `src/app/(store)/bolsa/loading.tsx`: skeletons con la forma de la ficha (galería, título, variantes y botón) y de la bolsa (artículos y resumen), con el mismo brillo del catálogo y `role="status"`. Sustituyen al logo en esas dos rutas para que la página no salte al cargar.
- `src/app/loading.tsx`: carga de ruta del resto de la tienda con `BrandLoader` (`src/components/ui/BrandLoader.tsx`). Cubre la pantalla con el logo (`public/brand/lowkey-saints-logo.webp`, 640×384, ~50 KB, generado desde `lowkey Saints sin fondo.png`), una entrada con desenfoque, un brillo dorado recortado a la silueta del logo y una barra indeterminada. Solo aparece mientras Next resuelve la ruta (no es un splash de entrada) y tras 150 ms de espera. Con movimiento reducido el logo queda fijo.
- `ProductGrid.tsx`: `grid-cols-2 sm:grid-cols-3 lg:grid-cols-4`. Gestiona la vista rápida y devuelve el foco al botón que la abrió. Sin productos muestra un estado vacío: ícono, «No hay productos disponibles» y un texto. Si hay filtros activos, `CatalogSection` le pasa `onClearFilters` y aparece «Limpiar filtros».
- `CatalogSection.tsx`: si la API falla, muestra «No pudimos cargar el catálogo» con «Reintentar» (incrementa `reloadKey`), sin el mensaje técnico. La paginación (`<nav>`, «1 de N») solo aparece con más de una página.
- `ProductCard.tsx`: imagen principal y alternativa (la alternativa aparece con hover o foco, reglas `.product-card__alternate` en `globals.css`), insignia (`Agotado`, u `Oferta` si `compareAtPrice > price`), precio con `formatPrice`, muestras de color y botón de vista rápida. En móvil, ese botón es un círculo de 44 px solo con ícono (el nombre accesible sigue siendo «Vista rápida de …»); desde `sm` muestra «VISTA RÁPIDA». Imagen y nombre enlazan a `/productos/[slug]`.
- `ProductImage.tsx`: envuelve `next/image` con `fill` en un marco 4:5. Usa `src/data/catalog-image-originals.json` (sustituye la ruta por el original) y `catalog-image-frames.json` (`clip-path` por archivo) para alinear las fotos importadas.
- `QuickViewModal.tsx`: diálogo con galería, selección de color y talla, y enlace a la ficha. No agrega a la bolsa; la compra se hace en la [ficha de producto](../ficha-producto/ficha-y-galeria.md).

Los datos de la tarjeta vienen de la API; ver [Modelo de tarjetas](./modelo-de-tarjetas.md).

## Footer y páginas de ayuda

- `src/lib/store-contact.ts` es la fuente única de datos públicos: Instagram (`@lowkey_saints`), correo (`hola@lowkey-saints.com`, simulado), puntos de entrega (`PICKUP_POINTS`) y `getWhatsApp()`. Este último lee `WHATSAPP_PHONE` (la misma variable que usa la API para el enlace del pedido) y solo debe llamarse desde Server Components; si falta o es inválida, la tarjeta de WhatsApp no se muestra.
- `src/components/icons/InstagramIcon.tsx` sustituye al ícono de marca que `lucide-react` 1.x ya no incluye.
- `src/components/sections/InfoPage.tsx` da la estructura común de las páginas de ayuda.
- Rutas: `/envios` (puntos de entrega: Punto Guadiana, Paseo Durango y Portal Durango), `/preguntas-frecuentes` (catálogo → bolsa → pedido → WhatsApp, pago, entrega y avisos de reposición) y `/contacto` (WhatsApp, correo e Instagram).
- Políticas (`PolicySection.tsx` para cada bloque): `/cambios-y-devoluciones` (revisión al recibir, cambio de talla según disponibilidad, defectos) y `/aviso-de-privacidad` (datos que se recaban, finalidades, derechos y contacto). **Son un borrador que el negocio debe revisar**; no fijan plazos ni montos.
- Footer en cuatro columnas desde `lg`: marca; Ayuda; Políticas con «Formas de pago: efectivo o transferencia, coordinado por WhatsApp»; y Síguenos con WhatsApp (si existe `WHATSAPP_PHONE`) e Instagram. No hay newsletter: requeriría tabla, endpoint y despliegue.
- Para agregar o quitar un punto de entrega, edita `PICKUP_POINTS`; las páginas se actualizan solas.

## Recursos

- Fotografía editorial en `public/images/editorial/` (`.webp`) y del catálogo en `public/images/catalog/`.
- Favicon e ícono de Apple: `public/lowkey Saints Imagen.png`, configurado en `metadata.icons` de `src/app/layout.tsx`.
- `public/images/hero-editorial.svg`: imagen de respaldo cuando un producto no tiene fotos (`catalog-product.ts`, `ProductDetail.tsx`, `ProductImageModal.tsx`). Fondo `bone` 4:5, gancho Phosphor Thin con halo dorado y la marca en versalitas.
- Íconos de línea fina: `src/components/icons/PhosphorThin.tsx` (`CoatHangerThinIcon`, `HoodieThinIcon`). Son los SVG de [Phosphor Icons](https://phosphoricons.com) 2.1.1, peso _thin_, copiados tal cual (licencia MIT, atribución en el archivo); no se instaló el paquete.

## Pruebas

- `tests/storefront.browser.spec.ts`: navegación (URL del catálogo, búsqueda, header, saltar al contenido) y maquetado a 375, 768 y 1440 px, sin desbordamiento horizontal.
- `tests/shop.browser.spec.ts`: catálogo → bolsa → recibo del pedido.
- `tests/store-pages.browser.spec.ts`: el home sin tira de beneficios ni aviso, el footer con las políticas y las formas de pago, y que `robots.txt`, `sitemap.xml` y `/opengraph-image` respondan.
- `tests/loader.browser.spec.ts`: ciclo de vida del skeleton del catálogo (8 tarjetas, `role="status"`, animación desactivada con movimiento reducido) y loaders de otras páginas.

## Decisiones y limitaciones

- El catálogo salió del home a `/catalogo` para tener URL propia; el home conserva una selección (lo nuevo y categorías).
- El carrusel y los tiles contienen textos `sr-only` (posición absoluta); `.store-rail` lleva `position: relative` para que no desborden la página horizontalmente.
- No hay grid de Instagram ni lookbook: las fotos de catálogo tienen fondo blanco (alguna con gancho) y no funcionan como fotografía de estilo de vida. Se usa un enlace a Instagram en el bloque editorial.
- El bloque editorial y el hero comparten imágenes (`essentials-bone.webp`); solo hay dos fotos editoriales.
- La barra de anuncio superior se eliminó (decía «Envíos a todo México», que contradecía `/envios`).
- `.shop-button` se conserva: lo usan el admin y `AdminButton`.
- Checklist original: «el Hero carga recursos de forma diferida» y «las tarjetas alternan imagen sin salto de layout» se cumplen con `next/image` en marcos de proporción fija; no hay una medición de CLS automatizada.
