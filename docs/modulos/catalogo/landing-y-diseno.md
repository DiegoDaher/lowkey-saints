# Landing y diseño

> Tickets: **CAT-01** (hero y maquetado) y **CAT-02** (cuadrícula y tarjetas) · Módulo: [Catálogo](./README.md) · Ruta: `/` · Acceso: público

Página de inicio de la tienda: hero editorial, sección de catálogo con cuadrícula y vista rápida, bloque editorial, y las páginas de ayuda del footer.

> **Diferencias con la especificación original:** la ruta es `src/app/(store)/page.tsx`, no `(public)/page.tsx`. Los componentes viven en `src/components/catalog/` y `src/components/sections/`, no en `src/modules/catalog/ui/components/`.

## Estructura de la página

`src/app/(store)/page.tsx` (Server Component), en orden:

1. **Hero** (`src/components/sections/Hero.tsx`, cliente): recibe `collection`, `title`, `subtitle` y exactamente dos imágenes (`images: [HeroImage, HeroImage]`). La primera se precarga (`preload`) y la segunda se carga en modo `eager`. El CTA «VER COLECCIÓN» enlaza a `/#catalogo` y limpia los filtros (`resetFilters`).
2. **Catálogo** (`src/components/catalog/CatalogSection.tsx`, cliente, `id="catalogo"`): barra de orden y filtros, cuadrícula y paginación. Ver [Filtros y búsqueda](./filtros-y-busqueda.md).
3. **Bloque editorial** («Menos ruido. Más tú.»).

El layout `src/app/(store)/layout.tsx` monta `StoreShell`, que envuelve la tienda con `CatalogFilterProvider` y la bolsa. `Header.tsx`, `AnnouncementBar.tsx` (enlaza a `/envios`) y `Footer.tsx` completan el marco.

En móvil, el título del hero va de 3.5 a 6rem y el collage es más bajo, para que «VER COLECCIÓN» quede arriba del pliegue. El título entra solo con desplazamiento (`store-rise`, nunca transparente), para no retrasar el LCP. La bajada y el botón sí hacen fade.

`src/app/layout.tsx` define `metadataBase` (desde `SITE_URL`, con `http://localhost:3000` de respaldo) y Open Graph con `essentials-bone.webp`.

## Tokens visuales

Definidos en `src/app/globals.css` con `@theme inline` de Tailwind CSS 4: `ink`, `paper`, `bone`, `line`, `muted`, `gold` (con `gold-dark` y `gold-soft`) y `sale`. Tipografías: `font-sans` (Inter), `font-display` (Barlow Condensed) y `font-script` (Kaushan Script). El dorado se reserva para acentos; el anillo de foco global usa `gold-dark` (el `gold` da ~2.2:1 sobre blanco, por debajo del 3:1 que pide WCAG para elementos no textuales). Los textos pequeños usan tonos con contraste suficiente sobre fondos claros.

Reglas de pulido de la tienda:

- **Texto mínimo de 12 px** (`text-xs`/`0.75rem`). Los eyebrows en mayúsculas usan un tracking de 0.1 a 0.14em. Solo el contador de la bolsa del header es más pequeño.
- **Radios**: pastilla (`rounded-full`) para acciones, selects e inputs; `rounded-xl` para chips de talla y miniaturas; 1.3 a 1.6rem para tarjetas y superficies.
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
- `src/app/loading.tsx`: carga de ruta de la tienda con `BrandLoader` (`src/components/ui/BrandLoader.tsx`). Cubre la pantalla con el logo (`public/brand/lowkey-saints-logo.webp`, 640×384, ~50 KB, generado desde `lowkey Saints sin fondo.png`), una entrada con desenfoque, un brillo dorado recortado a la silueta del logo y una barra indeterminada. Solo aparece mientras Next resuelve la ruta (no es un splash de entrada) y tras 150 ms de espera. Con movimiento reducido el logo queda fijo.
- `ProductGrid.tsx`: `grid-cols-2 sm:grid-cols-3 lg:grid-cols-4`. Gestiona la vista rápida y devuelve el foco al botón que la abrió. Sin productos muestra un estado vacío: ícono, «No hay productos disponibles» y un texto. Si hay filtros activos, `CatalogSection` le pasa `onClearFilters` y aparece «Limpiar filtros».
- `CatalogSection.tsx`: si la API falla, muestra «No pudimos cargar el catálogo» con «Reintentar» (incrementa `reloadKey`). La paginación (`<nav>`, «1 de N») solo aparece con más de una página.
- `ProductCard.tsx`: imagen principal y alternativa (la alternativa aparece con hover o foco, reglas `.product-card__alternate` en `globals.css`), insignia (`Agotado`, u `Oferta` si `compareAtPrice > price`), precio con `formatPrice`, muestras de color y botón de vista rápida. En móvil, ese botón es un círculo de 44 px solo con ícono (el nombre accesible sigue siendo «Vista rápida de …»); desde `sm` muestra «VISTA RÁPIDA». Imagen y nombre enlazan a `/productos/[slug]`.
- `ProductImage.tsx`: envuelve `next/image` con `fill` en un marco 4:5. Usa `src/data/catalog-image-originals.json` (sustituye la ruta por el original) y `catalog-image-frames.json` (`clip-path` por archivo) para alinear las fotos importadas.
- `QuickViewModal.tsx`: diálogo con galería, selección de color y talla, y enlace a la ficha. No agrega a la bolsa; la compra se hace en la [ficha de producto](../ficha-producto/ficha-y-galeria.md).

Los datos de la tarjeta vienen de la API; ver [Modelo de tarjetas](./modelo-de-tarjetas.md).

## Footer y páginas de ayuda

- `src/lib/store-contact.ts` es la fuente única de datos públicos: Instagram (`@lowkey_saints`), correo (`hola@lowkey-saints.com`, simulado), puntos de entrega (`PICKUP_POINTS`) y `getWhatsApp()`. Este último lee `WHATSAPP_PHONE` (la misma variable que usa la API para el enlace del pedido) y solo debe llamarse desde Server Components; si falta o es inválida, la tarjeta de WhatsApp no se muestra.
- `src/components/icons/InstagramIcon.tsx` sustituye al ícono de marca que `lucide-react` 1.x ya no incluye.
- `src/components/sections/InfoPage.tsx` da la estructura común de las páginas de ayuda.
- Rutas: `/envios` (puntos de entrega: Punto Guadiana, Paseo Durango y Portal Durango), `/preguntas-frecuentes` (catálogo → bolsa → pedido → WhatsApp, pago, entrega y avisos de reposición) y `/contacto` (WhatsApp, correo e Instagram).
- Para agregar o quitar un punto de entrega, edita `PICKUP_POINTS`; las páginas se actualizan solas.

## Recursos

- Fotografía editorial en `public/images/editorial/` (`.webp`) y del catálogo en `public/images/catalog/`.
- Favicon e ícono de Apple: `public/lowkey Saints Imagen.png`, configurado en `metadata.icons` de `src/app/layout.tsx`.
- `public/images/hero-editorial.svg`: imagen de respaldo cuando un producto no tiene fotos (`catalog-product.ts`, `ProductDetail.tsx`, `ProductImageModal.tsx`). Fondo `bone` 4:5, gancho Phosphor Thin con halo dorado y la marca en versalitas.
- Íconos de línea fina: `src/components/icons/PhosphorThin.tsx` (`CoatHangerThinIcon`, `HoodieThinIcon`). Son los SVG de [Phosphor Icons](https://phosphoricons.com) 2.1.1, peso _thin_, copiados tal cual (licencia MIT, atribución en el archivo); no se instaló el paquete.

## Pruebas

- `tests/storefront.browser.spec.ts`: navegación y maquetado a varios anchos.
- `tests/shop.browser.spec.ts`: catálogo → bolsa → recibo del pedido.
- `tests/loader.browser.spec.ts`: ciclo de vida del skeleton del catálogo (8 tarjetas, `role="status"`, animación desactivada con movimiento reducido) y loaders de otras páginas.

## Decisiones y limitaciones

- `src/data/mock-products.ts` ya no se usa: el catálogo consume `GET /v1/products`. Puede eliminarse.
- El header no tiene botón de búsqueda. Se quitó el marcador «Buscar (próximamente)» porque no hacía nada (y descentraba el logo en móvil). La API ya admite `q`; cuando exista la interfaz, se agrega el ícono junto a la bolsa.
- La barra de anuncio dice «Envíos a todo México», pero `/envios` y la FAQ solo listan puntos de entrega en Durango. Hay que confirmar el texto con negocio.
- Checklist original: «el Hero carga recursos de forma diferida» y «las tarjetas alternan imagen sin salto de layout» se cumplen con `next/image` en marcos de proporción fija; no hay una medición de CLS automatizada.
