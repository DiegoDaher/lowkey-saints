# Base de datos y backend de Lowkey Saints

## Arquitectura implementada

Next.js consume la API de Supabase Edge Functions. Las funciones usan Prisma 7 con adaptador PostgreSQL y runtime Deno. Supabase aloja PostgreSQL, Auth, Storage y Cron. Next.js se publica en Vercel.

El esquema está en prisma/schema.prisma; el único historial SQL está en prisma/migrations. prisma.config.ts usa DIRECT_URL (pooler en modo sesión, puerto 5432); APP_DATABASE_URL es la conexión exclusiva del backend. La aplicación web no importa Prisma.

## Reglas de negocio

- Moneda MXN, importes Decimal(10,2); la API serializa decimales como cadenas.
- Cada producto admite varias categorías, hasta 12 fotografías y hasta 3 complementos distintos, sin autorreferencias.
- Stock significa unidades disponibles para reservar. La bolsa local no reserva.
- Crear una orden descuenta disponibilidad y guarda sus líneas históricas dentro de una transacción serializable. La reserva dura 24 horas.
- Una clave de idempotencia solo puede reutilizarse con los mismos datos. Los importes enviados por el navegador se rechazan.
- Pendiente puede confirmarse o cancelarse; confirmado puede enviarse. Un pendiente vencido no puede pagarse a mano; solo el webhook de Stripe puede confirmarlo mientras siga pendiente, y un pago que llega tras la cancelación queda como `PAID_AFTER_EXPIRY`. Los pedidos con `paymentMethod = STRIPE` solo los confirma el webhook (ver [Pago en línea con Stripe](../modulos/pedidos/pagos-stripe.md)). Cancelación y expiración restituyen stock una sola vez.
- Ajustar inventario requiere la versión que se leyó; una edición desactualizada devuelve 409.
- SKU único, producto/talla/color único; archivo lógico de productos y variantes conserva pedidos históricos.
- ADMIN administra catálogo, imágenes, precios, costos, roles y operaciones. OPERATOR consulta catálogo, ajusta existencias y opera pedidos. Nadie puede modificar su propio rol desde el panel.
- Costos se almacenan en ProductCost. El catálogo nunca los selecciona. Utilidad = venta menos costo; porcentaje no aplicable cuando venta es cero.

## Seguridad

Las tablas tienen RLS forzada, sin permisos para anon/authenticated. La API verifica el token con Supabase Auth y consulta el perfil activo en cada operación administrativa. El usuario SQL lowkey_api no posee tablas ni BYPASSRLS; su política permite operaciones del backend, cuya autorización por rol se implementa en las funciones. RLS no interpreta automáticamente la identidad de Prisma.

Las funciones api/jobs desactivan la verificación JWT del gateway porque la primera también sirve operaciones públicas y la segunda usa un secreto independiente. API valida explícitamente cada ruta administrativa; jobs exige JOB_SECRET. Las claves secretas y conexiones nunca son variables NEXT_PUBLIC.

Los endpoints de escritura aplican presupuestos persistentes por minuto (global y por IP/usuario, más teléfono/correo para pedidos y suscripciones). CORS restringe los orígenes; no sustituye autenticación. Las subidas validan firma, tipo y tamaño y solo se aceptan para administradores. Storage permite lectura pública de imágenes; la escritura ocurre mediante el backend.

## API

Catálogo completo de endpoints, permisos por rol, códigos de error y límites: [API REST](./api.md). Los contratos y validadores compartidos están en `supabase/functions/_shared/contracts.ts`.

## Notificaciones y tareas

El reabastecimiento de cero a positivo, y desarchivar una variante o producto con stock, crea una notificación única por suscripción/generación (o reactiva la que el archivo dejó CANCELLED). La cola persiste reintentos, bloqueo temporal y resultado. `attempts` solo cuenta envíos reales al proveedor: esperar a que vuelva el stock no gasta intentos. `firstAttemptAt` marca el primer envío y abre la ventana de deduplicación de Resend, que recibe el ID de notificación como clave de idempotencia. Entregas inciertas fuera de esa ventana se marcan FAILED para revisión; un rechazo permanente (HTTP 400/401/403/422) también queda FAILED de inmediato. El Backoffice puede reintentar: dentro de la ventana sin riesgo, fuera de ella con confirmación explícita (`force`). No se garantiza entrega exactamente una vez entre dos sistemas externos.

Los correos llevan `List-Unsubscribe` y `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058). La URL de un clic es `POST /v1/unsubscribe/one-click?token=…` en la función api; un GET a la misma URL solo redirige (303) a `/baja?token=…` para confirmar.

Supabase Cron llama a `jobs` cada minuto; el worker procesa hasta 100 vencimientos y 25 mensajes por llamada. Un pedido vencido queda bloqueado para confirmación incluso antes del siguiente cron. Activación, diagnóstico y SQL de consulta: [Worker `jobs`](./jobs.md).

## Configuración y operación

Variables de entorno, orden de despliegue, creación del primer ADMIN y reversión: [Despliegue y entorno](./despliegue-y-entorno.md). Comandos de prueba: [Pruebas](./pruebas.md).

## Evidencia de despliegue: 19 de octubre de 2026

Las tres migraciones están aplicadas en Supabase. Las 14 tablas de negocio tienen RLS activada y forzada. Las funciones api y jobs están publicadas; se verificó una consulta dentro de una transacción Prisma en Edge. El import map usa `@prisma/client/runtime/wasm-compiler-edge`, necesario en el entorno Edge de Supabase; el runtime habitual de Node no es compatible allí.

La prueba remota pasó para acceso anónimo, usuario sin rol, STAFF y ADMIN, catálogo, protección de costos, idempotencia y transiciones de pedidos. Sus cuentas y datos temporales se eliminaron al terminar. Cron está activo cada minuto; sus últimas tres invocaciones devolvieron HTTP 200.

Pasaron validación/generación Prisma, pruebas unitarias y de integración, comprobación Deno, tipos, lint, dos recorridos de navegador y build de Next.js. Las pruebas de correo usan un proveedor simulado: falta configurar Resend y una URL pública para comprobar entrega y enlaces reales. La primera cuenta ADMIN permanente fue creada sin invitaciones; se verificaron su inicio de sesión con contraseña y su autorización ADMIN en la API desplegada.

Las pruebas de integración crean una base PostgreSQL local con nombre aleatorio, aplican todas las migraciones y la eliminan al terminar. Requieren el contenedor de pruebas en 127.0.0.1:55439; TEST_DATABASE_URL permite otro PostgreSQL local. No aceptan bases remotas.

## Matriz de requerimientos

| ID    | Evidencia implementada                                                                                        | Verificación                                              |
| ----- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| BD-01 | PostgreSQL y Prisma 7                                                                                         | validate, migraciones e integración                       |
| BD-02 | API catálogo paginado y categorías M:N                                                                        | API/navegador                                             |
| BD-03 | ShopService.atomic con transacciones serializables                                                            | Integración concurrente                                   |
| BD-04 | Product: descripción, materiales, especificaciones                                                            | Esquema/editor/ficha                                      |
| BD-05 | Category y ProductCategory                                                                                    | Migración/API filtros                                     |
| BD-06 | isArchived y edición versionada                                                                               | API/editor                                                |
| BD-07 | ProductImage ordenado + Storage                                                                               | API de archivos/editor                                    |
| BD-08 | SizeMeasurement y referencias del modelo                                                                      | Esquema/editor/ficha                                      |
| BD-09 | ProductComplement, unicidad y CHECK                                                                           | Migración/editor/ficha                                    |
| BD-10 | ProductVariant y matriz de existencias                                                                        | Panel/integración                                         |
| BD-11 | SKU único y disponibilidad; pocas unidades 1–3                                                                | Ficha/API                                                 |
| BD-12 | Reserva al crear orden, 24 horas                                                                              | Integración                                               |
| BD-13 | Cancelación transaccional                                                                                     | Doble cancelación concurrente                             |
| BD-14 | expiresAt, worker y Cron                                                                                      | Expiración y reejecución                                  |
| BD-15 | Descuento condicionado y versiones                                                                            | Última unidad, rollback, edición obsoleta                 |
| BD-16 | salePrice y ProductCost                                                                                       | API de finanzas                                           |
| BD-17 | Margen calculado en backend                                                                                   | Prueba de precio cero                                     |
| BD-18 | Orden antes del enlace WhatsApp                                                                               | API/navegador                                             |
| BD-19 | OrderItem con cantidad, variante y copias históricas                                                          | Integración                                               |
| BD-20 | Estados y transiciones restringidas                                                                           | Dominio/integración/API                                   |
| BD-21 | expiresAt requerido e índice compuesto                                                                        | Migración/expiración                                      |
| BD-22 | Correo normalizado                                                                                            | Validación y deduplicación                                |
| BD-23 | Canales, conversaciones y mensajes de WhatsApp (`wamid` único, un solo número por defecto, outbox, auditoría) | Integración `tests/whatsapp-integration.ts`               |
| BD-23 | RestockSubscription relacionada a variante                                                                    | FK y API                                                  |
| BD-24 | Listado administrativo por producto/talla/color                                                               | Panel de reposición                                       |
| BD-25 | Cola persistente y worker Resend                                                                              | Reintentos simulados; entrega real requiere configuración |
| BD-26 | Supabase Auth, login y proxy                                                                                  | Prueba de acceso anónimo y smoke cloud                    |
| BD-27 | ADMIN/STAFF, RLS y autorización por operación                                                                 | Pruebas SQL y smoke cloud                                 |

Esta matriz distingue implementación de activación: configurar el proveedor de correo sigue siendo necesario para enviar avisos reales. La cuenta ADMIN está activa y verificada. La publicación del frontend está fuera de esta entrega.

## Multimedia de producto (ADM-04)

La migración `202611180001_product_media` añade `ProductMediaAsset`, backfill de rutas referenciadas, FK desde `ProductImage.path` y RLS forzada. Se conserva la ruta como dato canónico y la URL pública derivada. `POST /admin/images` agrega `id` y `expiresAt`; `DELETE /admin/images/:id` descarta un temporal propio. Ambos requieren ADMIN. La limpieza de jobs está controlada por `MEDIA_CLEANUP_ENABLED=false` hasta completar la validación. Ver [contratos y despliegue de ADM-04](../modulos/admin/multimedia.md).

La migración `202612040001_product_image_color` añade `ProductImage.color` (texto opcional, nulo = foto general) con índice `(productId, color)` y un relleno aproximado desde el texto alternativo. El inventario la usa para mostrar la foto base de cada color.

La migración `202612060001_admin_user_status` (ADM-06) reemplaza `AdminProfile.active` por `status` (enum `AdminUserStatus`: `PENDING`, `ACTIVE`, `DISABLED`) y añade `invitedAt` y `confirmedAt`, con índice `(status, createdAt, id)` para el filtro de Usuarios. Los perfiles activos pasan a `ACTIVE` y los inactivos a `DISABLED`, con `confirmedAt = createdAt`. El valor por defecto es `ACTIVE` para los scripts de arranque; las invitaciones guardan `PENDING` de forma explícita. Ver [Usuarios y perfil](../modulos/admin/usuarios-y-perfil.md#estados).

La migración `202612100001_simulated_financial_data` carga **costos simulados** en `ProductCost` para que Finanzas tenga datos: solo a productos que aún no tienen costo (nunca sobrescribe costos reales) y no hace nada en una base vacía. Por orden de nombre reparte los productos en un patrón que cubre todos los estados del tablero: margen adecuado (costo 42–54 % del precio), margen bajo (72–78 %), pérdida (104–116 %) y algunos sin costo. Son cifras de demostración: reemplázalas por los costos reales desde Finanzas.

## Configuración financiera (ADM-05)

Se mantienen `Product.salePrice` y `ProductCost.costPrice` como Decimal(10,2). La migración `202611200001_financial_settings` añade `FinancialSettings`, singleton con id=1, umbral Decimal(5,2) entre 0 y 100 (inicial 30), versión no negativa y updatedAt. RLS habilitado y forzado; sin acceso para anon/authenticated. Guardar costos incrementa Product.version; el panel actualiza precio y costo en una única transacción. No hay backfill de costos. Ver [ADM-05](../modulos/admin/finanzas.md).

## Catálogo público (CAT-05)

`GET /products` vive en `supabase/functions/_shared/catalog/`: `GetCatalogFilteredUseCase` combina filtros y `PrismaCatalogRepository` consulta con `select` proyectado (sin materiales, especificaciones, medidas, SKU ni versión; máximo dos imágenes). Los parámetros se validan con `catalogQuery` y devuelven 400 si son inválidos. El orden por precio usa el índice `Product(isArchived, salePrice, id)` (migración `202611220001_catalog_price_index`). El listado administrativo `/admin/products` conserva su payload completo.
