# Ficha de producto y galería

> Ticket: **PDP-02** · Módulo: [Ficha de producto](./README.md) · Ruta: `/productos/[slug]` · Acceso: público

Vista detallada de una prenda: galería con zoom, selector de variantes, compra, textos editoriales, guía de tallas y «Completa el look».

> **Diferencia con la especificación original:** la ruta es `src/app/(store)/productos/[slug]/page.tsx`, no `(public)/producto/[slug]`. No hay acordeones de envío ni de cuidados: la entrega se resume en el bloque de confianza y el detalle está en `/envios` y `/preguntas-frecuentes`. Las instrucciones de cuidado no aparecen en ninguna página (lo más cercano es el texto de «Materiales» de la ficha).

## Estructura de la página

`src/components/shop/ProductDetail.tsx` (Client Component), en orden:

1. **Migas de pan**: Catálogo / categoría / producto. «Catálogo» lleva a `/catalogo` y la categoría a `/catalogo?categoria=<slug>` (`catalogHref`).
2. **Galería por color**: imagen principal y miniaturas redondeadas, que solo se muestran si hay más de una foto.
   - `colorGallery` (`src/modules/catalog/domain/variant-gallery.ts`) muestra primero las fotos del color elegido (`ProductImage.color`), luego las generales (`color = null`), y omite las de otros colores. Si ninguna aplica, muestra todas.
   - El índice de la foto pertenece a un color: al cambiar de color la galería vuelve a su primera foto.
   - En pantallas táctiles, deslizar la imagen principal cambia de foto (`swipeDirection`, umbral de 50 px horizontal; el scroll vertical sigue funcionando por `touch-action: pan-y`). Un contador «1 / N» aparece sobre la imagen en móvil.
   - Al pulsar la principal («Ampliar imagen», cursor `zoom-in`) se abre el visor con la misma galería. Desde `md` la galería queda fija (`sticky`).
   - La imagen principal y las miniaturas cargan con `loading="eager"` (la principal con `fetchPriority="high"`): están arriba del pliegue y la principal suele ser el LCP.
3. **Encabezado**: categorías como eyebrow, nombre (`text-4xl sm:text-5xl`, `text-balance`) y precio en `font-display`. Luego la descripción y el selector de variantes con su alerta de disponibilidad (ver [Variantes y disponibilidad](./variantes-y-disponibilidad.md)).
4. **Botón «Agregar a la bolsa»**, que abre el side-cart (ver [Bolsa y side-cart](./bolsa-y-side-cart.md)). Si la variante está agotada, aparece el formulario «Avísame cuando vuelva» ([Restock](../pedidos/restock-y-notificaciones.md)).
5. **Bloque de confianza**: entrega en los puntos de `PICKUP_POINTS` (`src/lib/store-contact.ts`, con enlace a `/envios`), pago por WhatsApp y apartado de 24 horas.
6. **Materiales**, **Especificaciones** y **Guía de tallas · cm**: acordeones `.store-disclosure` (la misma animación que la FAQ), cerrados por defecto. Cada uno se muestra solo si tiene contenido. La guía es una tabla con scroll horizontal (pecho, cintura y cadera por talla) y, si existe, «Modelo: &lt;altura&gt; cm · usa talla &lt;talla&gt;».
7. **Completa el look**: cuadrícula con el mismo marco que `ProductCard` (imagen alternativa al pasar el cursor) y enlace a la ficha (`/productos/<slug>`). Solo aparece si hay complementos.
8. **Barra de compra en móvil** (`.store-buy-bar`, solo `< md`): nombre, precio, variante y «Agregar». Si la variante está agotada muestra «Agotado» y «Elegir otra», que lleva al selector de variantes. Aparece mientras el bloque de compra está fuera de pantalla (`IntersectionObserver` con 96 px de margen inferior, para que nunca lo tape). Es un atajo visual: lleva `aria-hidden` y su botón `tabIndex={-1}`, porque el botón principal ya es el control accesible. Así las pruebas tampoco encuentran dos botones «Agregar a la bolsa».

El precio de oferta (`compareAtPrice`) no se muestra en la ficha: `CatalogProduct` no lo incluye.

## Página y metadatos

Mientras carga, `loading.tsx` de la ruta muestra un skeleton con la misma estructura (galería, título, variantes y botón).

`src/app/(store)/productos/[slug]/page.tsx` carga el producto con `loadProduct` (envuelto en `React.cache`, compartido por `generateMetadata` y la página):

- Si la API responde 404, llama a `notFound()` (la página 404 global).
- Ante otro error, muestra `InfoPage` con el mensaje y «Volver al catálogo».
- `generateMetadata`: título `<nombre> — Lowkey Saints`, descripción (160 caracteres) y Open Graph con la primera imagen. Las URL relativas se resuelven con `metadataBase` (`SITE_URL`) del layout raíz.

## Visor con zoom

`src/components/shop/ProductImageModal.tsx`:

`<dialog>` nativo con `showModal` (atrapa el foco y lo devuelve al cerrar; bloquea el scroll de `html`). La matemática vive en `src/components/shop/zoom.ts` (probada en `tests/pdp-cart-ux.test.ts`).

- Zoom de 1× a 3×: rueda del ratón, pellizco con dos dedos, botones «Acercar»/«Alejar», teclas `+`, `-` y `0` (restablece). Doble clic o doble toque alterna entre 1× y 2×.
- Con zoom, arrastrar desplaza la imagen sin dejar huecos (`clampPan`).
- Sin zoom, deslizar cambia de foto. También ← y →, botones Anterior/Siguiente (desde `sm`) y puntos «Ver imagen N».
- Contador «N / total» y porcentaje de zoom arriba; se cierra con Escape o «Cerrar visor».

## Datos

La página no hace consultas desde el cliente: recibe el `CatalogProduct` completo del Server Component (ver [Modelo de datos](./modelo-de-datos.md)). No requiere migraciones ni dependencias nuevas.

## Pruebas

- `tests/pdp-variants.browser.spec.ts`: ficha completa con API simulada, incluido «no horizontal overflow on mobile», la galería por color con el visor («gallery follows the chosen color and opens the viewer») y el enlace a la guía de tallas.
- `tests/pdp-cart-ux.test.ts`: `colorGallery`, `initialVariantId` y la matemática del zoom.
- `tests/storefront.browser.spec.ts`: navegación y layout de la tienda en varios anchos.
