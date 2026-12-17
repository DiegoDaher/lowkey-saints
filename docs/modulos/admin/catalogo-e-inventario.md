# Catálogo e inventario

> Ticket: **ADM-03** · Módulo: [Administración](./README.md) · Rutas: `/140210/productos` (ADMIN), `/140210/inventario` (ADMIN y OPERATOR)

Gestión de prendas y variantes, y una matriz de existencias por talla y color con guardado por lotes.

## Productos (`/140210/productos`)

Requiere `catalog:write` (solo ADMIN).

- Listado con búsqueda, categorías, filtro de activos, archivados o todos, y paginación.
- Crear, editar, archivar y restaurar productos y variantes. Las variantes que se agregan a un producto existente empiezan con stock cero; al crear un producto se pueden indicar existencias iniciales.
- «Nuevo con IA» abre el mismo editor con un borrador hecho a partir de fotos y notas (ver [Asistente de productos](./asistente-de-productos.md)).
- Archivar conserva las unidades, las referencias y los snapshots de pedidos. Restaurar un producto **no** restaura las variantes que se archivaron una por una.

### Editor de producto (modal)

- Pestañas: _Datos esenciales_, _Fotografías_, _Detalles y medidas_ y _Completa el look_. Al crear hay una quinta, _Tallas y colores_. El borrador se conserva al cambiar de pestaña.
- «Guardar» mantiene el editor abierto y «Guardar y cerrar» vuelve al catálogo. La Server Action `saveProduct` devuelve el producto guardado en `data` para actualizar el ID y la versión sin duplicados.
- El detalle se carga una vez por apertura; si falla, el guardado queda bloqueado hasta reintentar.
- _Completa el look_: hasta tres complementos, con portada y nombre, búsqueda diferida y paginación. Los candidatos se consultan al abrir esa pestaña.
- _Tallas y colores_: colores con su tono y, por talla, existencias y SKU (máximo 100 variantes). Es opcional. Un color nuevo repite las tallas del anterior y un SKU vacío usa el sugerido. Se guarda junto con el producto en una sola transacción: si un SKU ya existe, no se crea nada. Después, las variantes se editan en su propio modal y las existencias en Inventario.
- Las fotografías siguen el flujo de [Multimedia](./multimedia.md). Guardar y cerrar están bloqueados mientras hay subidas en curso.

### Límites de captura

| Campo                             | Regla al escribir                                                        |
| --------------------------------- | ------------------------------------------------------------------------ |
| Nombre                            | Máximo 80 caracteres, con contador                                       |
| Dirección del producto (slug)     | Máximo 80; se normaliza a minúsculas, sin acentos, espacios → guiones    |
| Precio de venta                   | Solo números, hasta 8 enteros y 2 decimales                              |
| Medidas por talla y estatura (cm) | Solo números, hasta 3 enteros y 2 decimales; 0 se rechaza al guardar     |
| Talla / talla del modelo          | Máximo 30 caracteres                                                     |
| Descripción, materiales, especif. | 10 000 / 2 000 / 5 000 caracteres, con contador                          |
| Texto alternativo de foto         | Máximo 200 caracteres                                                    |
| Color de variante                 | Máximo 60 caracteres, con contador                                       |
| SKU                               | Máximo 80; solo mayúsculas, números y guiones (se convierte al escribir) |
| Existencias                       | Solo enteros de 0 a 100 000                                              |

Las mismas reglas valida el servidor (`productInput`, `variantInput`). Las medidas en cm coinciden con las columnas `Decimal(5,2)` y su `CHECK > 0`.

### Editor de variantes (modal)

- Modal propio, con protección de cambios al cerrarlo o cambiar de variante.
- Después de una mutación se recarga el detalle; si esa lectura falla, se bloquean nuevas mutaciones hasta reintentar.
- El catálogo se refresca al cerrar solo si hubo guardados.

## Inventario (`/140210/inventario`)

Requiere `stock:write` (ADMIN y OPERATOR). OPERATOR consulta y actualiza existencias, pero no administra el catálogo ni las variantes.

- Una tarjeta por prenda (`.admin-card`) con miniatura, total de unidades, número de colores y tallas, e insignias "Archivado" y "N modificadas".
- Dentro de la tarjeta hay un bloque por color (`<fieldset>` con leyenda accesible "Existencias de {prenda}, color {color}"). Cada bloque muestra:
  - La foto base del color (`colorPhoto` en `src/modules/inventory/domain/color-photo.ts`). Usa primero una foto con ese color, después una foto general y por último la portada. Sin fotos muestra "Sin foto". Si la foto no es la propia del color aparece la insignia "Foto general".
  - La muestra del color, el nombre, las unidades y las tallas.
  - Una fila por talla con su campo de existencias (etiqueta accesible `{prenda}: {talla} / {color}`), el SKU y las insignias "Archivada" o "Modificada". Las combinaciones inexistentes muestran `—` y las archivadas son de solo lectura.
- El bloque con foco se resalta (`:focus-within`). Los bloques y filas modificados llevan fondo y borde de advertencia además de la insignia de texto.
- La barra fija muestra "Editando: {prenda} · {color} / {talla}", con la foto y la muestra de la celda enfocada (`InventoryEditing.tsx`). No es región viva, porque el foco ya anuncia la etiqueta del campo. Se limpia al guardar, descartar o recargar.
- El borrador registra solo las celdas modificadas de la página actual, hasta **100 por lote** (`src/modules/inventory/domain/stock-draft.ts`).
- Antes de cambiar filtros, de página o de enlace se ofrece guardar, descartar o cancelar. Al recargar o cerrar se usa la advertencia nativa del navegador. Los borradores viven solo en memoria.

## Contratos API

Prefijo: `/functions/v1/api/v1`. Las Server Actions de `src/modules/inventory/application/actions.ts` (`saveProduct`, `setProductArchived`, `saveVariant`, `updateStock`) autentican, autorizan y validan antes de llamar a la API con el token del usuario. Prisma y las credenciales privilegiadas solo existen en el backend.

| Método y ruta                | Permiso       | Contrato                                                                                                                                                                                     |
| ---------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/products`        | catalog:read  | `state=active\|archived\|all`; si se omite equivale a `all` (compatibilidad). Listado y conteo corren en paralelo; Prisma usa `relationJoins` (un JOIN en vez de una consulta por relación). |
| `GET /admin/products/:id`    | catalog:read  | Detalle completo con complementos (lo carga el editor al abrirse).                                                                                                                           |
| `POST /admin/products`       | catalog:write | Crear producto, con `variants` opcional: `[{ size, color, colorHex, sku, stock }]`, máximo 100, sin SKU ni combinaciones repetidas. Todo en una transacción.                                 |
| `POST /admin/products/draft` | catalog:write | Borrador con IA; no guarda nada. Ver [Asistente de productos](./asistente-de-productos.md).                                                                                                  |
| `PUT /admin/products/:id`    | catalog:write | Editar producto con versión optimista obligatoria.                                                                                                                                           |
| `PATCH /admin/products/:id`  | catalog:write | `{ version, isArchived }`: archivar o restaurar.                                                                                                                                             |
| `POST /admin/variants`       | catalog:write | Crear variante (stock 0).                                                                                                                                                                    |
| `PATCH /admin/variants/:id`  | catalog:write | Talla, color, hexadecimal, SKU y estado, con versión obligatoria. No cambia el stock ni el producto propietario.                                                                             |
| `PATCH /admin/stock`         | stock:write   | `{ changes: [{ id, version, stock }] }`. Transacción serializable, versiones optimistas, enteros 0–100000, rollback completo ante conflicto.                                                 |

- Se rechazan cambios de stock sobre productos o variantes archivados.
- Reponer desde cero mantiene el outbox transaccional que dispara los avisos de reposición (ver [Restock y notificaciones](../pedidos/restock-y-notificaciones.md)).
- OPERATOR recibe el catálogo **sin costos**; los costos solo se exponen en [Finanzas](./finanzas.md).

## Código

| Pieza                   | Ubicación                                                                                                                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Páginas                 | `src/app/(admin)/admin/(protected)/productos/`, `inventario/`                                                                                                                                                                         |
| Catálogo y editores     | `src/components/admin/CatalogWorkspace.tsx`, `ProductEditor.tsx`, `ProductDetailsSection.tsx`, `ProductLookSection.tsx`, `ProductVariantsSection.tsx`, `new-variants.ts`, `VariantEditor.tsx`, `product-draft.ts`, `useCategories.ts` |
| Matriz de inventario    | `src/components/admin/InventoryMatrix.tsx`, `InventoryEditing.tsx`, estilos `.admin-inventory-*` en `src/app/(admin)/admin.css`                                                                                                       |
| Foto base por color     | `src/modules/inventory/domain/color-photo.ts`                                                                                                                                                                                         |
| Server Actions          | `src/modules/inventory/application/actions.ts`                                                                                                                                                                                        |
| Borrador de stock       | `src/modules/inventory/domain/stock-draft.ts`                                                                                                                                                                                         |
| Campos y filtros        | `src/components/admin/fields/NumericInput.tsx`, `CharCounter.tsx`, `src/lib/input-filters.ts`, `fieldLimits` en `contracts.ts`                                                                                                        |
| Lógica de negocio (API) | `supabase/functions/_shared/service.ts`, `contracts.ts`                                                                                                                                                                               |

## Despliegue

La foto por color requiere la migración `202612040001_product_image_color` (columna opcional `ProductImage.color`, ver [Multimedia](./multimedia.md)). No añade credenciales nuevas en Next.js. Aplicar la migración, publicar después las Edge Functions (el contrato acepta clientes que no envían `color`) y al final Next.js. Publicar primero las Edge Functions con contratos compatibles y después Next.js. Verificar ambos roles en staging antes de producción.

## Pruebas

`tests/inventory.test.ts`, `tests/color-photo.test.ts`, `tests/input-filters.test.ts`, `tests/inventory.browser.spec.ts`, `tests/admin-modals.browser.spec.ts` y los escenarios ADM-03 de `tests/integration.ts`, además de las regresiones de autenticación y pedidos.
