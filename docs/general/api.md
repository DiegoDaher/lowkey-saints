# API REST (Edge Function `api`)

Toda la lógica de negocio se expone desde una sola Supabase Edge Function escrita en TypeScript para Deno. Next.js no tiene Route Handlers de negocio: `src/lib/api.ts` llama directamente a esta API.

- **Base:** `https://<proyecto>.supabase.co/functions/v1/api/v1`
- **Código:** `supabase/functions/api/index.ts` (arranque) y `supabase/functions/api/handler.ts` (enrutado)
- **Contratos Zod:** `supabase/functions/_shared/contracts.ts` y `financial-contracts.ts`
- **Permisos:** `supabase/functions/_shared/admin-access.ts`

## Comportamiento común

| Aspecto           | Regla                                                                                                                                                                                                                                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CORS              | Solo los orígenes de `ALLOWED_ORIGINS` (lista separada por comas). Un origen distinto recibe 403. `OPTIONS` responde 204.                                                                                                                                                         |
| Cabeceras         | `Content-Type: application/json`, `Cache-Control: no-store`, `Vary: Origin`.                                                                                                                                                                                                      |
| Autenticación     | Rutas `/v1/admin/*`: `Authorization: Bearer <JWT de Supabase Auth>`. La API valida el token con `auth.getUser` y lee `AdminProfile` (`status`, `role`); solo `ACTIVE` usa sus permisos.                                                                                           |
| Autorización      | `adminPermission(ruta, método)` asigna un permiso; una ruta o método no registrado devuelve 403 aunque el usuario sea ADMIN.                                                                                                                                                      |
| Límite de cuerpo  | JSON hasta 200 000 bytes; imágenes hasta 5 MiB (`_shared/request-body.ts`). Al excederlo se cancela el flujo y responde 413.                                                                                                                                                      |
| Límite de tráfico | Toda petición que no sea `GET`: presupuesto global de 1000/min y por usuario (120/min) o IP (20/min) con clave `HMAC(RATE_LIMIT_SECRET)`. Pedidos: 5 por teléfono; restock: 5 por correo; borradores con IA: 5 por usuario. Sin `RATE_LIMIT_SECRET` las escrituras devuelven 503. |
| Imágenes          | Cualquier campo `images[]` de la respuesta se completa con la `url` pública de Storage (`product-images`).                                                                                                                                                                        |

### Errores

Formato: `{ "error": "mensaje", "issues"?: [{ path, message }] }`.

| Código | Cuándo                                                                                                                                  |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | Validación Zod (`issues` incluido) o regla de negocio                                                                                   |
| 401    | Sin token o token no válido                                                                                                             |
| 403    | Origen no permitido, perfil inactivo o sin permiso                                                                                      |
| 404    | Recurso o ruta inexistente                                                                                                              |
| 409    | Conflicto de `version`, transición inválida o violación de unicidad (Prisma P2002/P2003/P2025)                                          |
| 413    | Cuerpo demasiado grande                                                                                                                 |
| 429    | Límite de tráfico agotado                                                                                                               |
| 503    | Configuración pendiente (`RATE_LIMIT_SECRET`, número de WhatsApp de la tienda o `WHATSAPP_PHONE`, `GEMINI_API_KEY`, `AI_PRODUCT_MODEL`) |
| 500    | Error no controlado; solo se registra el nombre del error                                                                               |

## Endpoints públicos

| Método y ruta                         | Uso                                                                                                                    | Documentación                                                                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `GET /categories`                     | Categorías ordenadas por nombre                                                                                        | [Filtros y búsqueda](../modulos/catalogo/filtros-y-busqueda.md)                                                |
| `GET /store/contact`                  | `{ whatsappPhone }`: número de la tienda (canal por defecto o `WHATSAPP_PHONE`)                                        | [WhatsApp](../modulos/whatsapp/README.md)                                                                      |
| `GET /products`                       | Catálogo (tarjetas, sin archivados); `page`, `category`, `q`, `min`, `max`, `size[]`, `color[]`, `sort`; 24 por página | [Filtros y búsqueda](../modulos/catalogo/filtros-y-busqueda.md)                                                |
| `GET /products/:slug`                 | Ficha con variantes activas y complementos                                                                             | [Modelo de datos](../modulos/ficha-producto/modelo-de-datos.md)                                                |
| `POST /orders`                        | Crea el pedido y devuelve recibo y `whatsappUrl` (201); con `paymentMethod: STRIPE` también `checkoutUrl`              | [Creación de pedidos](../modulos/pedidos/creacion-y-whatsapp.md), [Stripe](../modulos/pedidos/pagos-stripe.md) |
| `GET /orders/:id`                     | Estado público del pedido y su pago, sin datos personales (página de confirmación)                                     | [Stripe](../modulos/pedidos/pagos-stripe.md)                                                                   |
| `POST /webhooks/stripe`               | Webhook de Stripe con firma `Stripe-Signature`; solo aplica el presupuesto global                                      | [Stripe](../modulos/pedidos/pagos-stripe.md)                                                                   |
| `POST /restock`                       | Suscripción «Avísame»: 201 `created` o 200 `active`/`reactivated`/`unsubscribed`                                       | [Restock](../modulos/pedidos/restock-y-notificaciones.md)                                                      |
| `POST /unsubscribe`                   | Baja con `{ token }` desde `/baja`                                                                                     | [Restock](../modulos/pedidos/restock-y-notificaciones.md)                                                      |
| `GET/HEAD /unsubscribe/one-click`     | Redirige (303) a `SITE_URL/baja?token=…` para confirmar                                                                | [Restock](../modulos/pedidos/restock-y-notificaciones.md)                                                      |
| `POST /unsubscribe/one-click?token=…` | Baja de un clic (RFC 8058); solo aplica el presupuesto global                                                          | [Restock](../modulos/pedidos/restock-y-notificaciones.md)                                                      |

## Endpoints de administración

Todas requieren token. Columna **Rol**: _ambos_ = ADMIN y OPERATOR; _ADMIN_ = solo ADMIN.

| Método y ruta                                                        | Permiso           | Rol      | Uso                                                                               | Documentación                                                        |
| -------------------------------------------------------------------- | ----------------- | -------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `GET /admin/me`                                                      | `session`         | ambos    | Perfil verificado                                                                 | [Autenticación](../modulos/admin/autenticacion-y-acceso.md)          |
| `GET /admin/health`                                                  | `health`          | ADMIN    | Consulta en transacción y estado TLS (`pg_stat_ssl`)                              | [Arquitectura](./arquitectura.md)                                    |
| `GET /admin/products`                                                | `catalog:read`    | ambos    | Listado paginado (24); filtros del catálogo y `state=active\|archived\|all`       | [Catálogo e inventario](../modulos/admin/catalogo-e-inventario.md)   |
| `GET /admin/products/:id`                                            | `catalog:read`    | ambos    | Producto con complementos                                                         | [Catálogo e inventario](../modulos/admin/catalogo-e-inventario.md)   |
| `POST /admin/products`                                               | `catalog:write`   | ADMIN    | Crear producto, con `variants` opcional (201)                                     | [Catálogo e inventario](../modulos/admin/catalogo-e-inventario.md)   |
| `POST /admin/products/draft`                                         | `catalog:write`   | ADMIN    | Borrador con IA desde fotos y notas; no guarda                                    | [Asistente de productos](../modulos/admin/asistente-de-productos.md) |
| `PUT /admin/products/:id`                                            | `catalog:write`   | ADMIN    | Editar con `version`                                                              | [Catálogo e inventario](../modulos/admin/catalogo-e-inventario.md)   |
| `PATCH /admin/products/:id`                                          | `catalog:write`   | ADMIN    | Archivar o reactivar (`version`, `isArchived`)                                    | [Catálogo e inventario](../modulos/admin/catalogo-e-inventario.md)   |
| `POST /admin/variants`                                               | `catalog:write`   | ADMIN    | Crear variante (201)                                                              | [Catálogo e inventario](../modulos/admin/catalogo-e-inventario.md)   |
| `PATCH /admin/variants/:id`                                          | `catalog:write`   | ADMIN    | Editar o archivar variante con `version`                                          | [Catálogo e inventario](../modulos/admin/catalogo-e-inventario.md)   |
| `PATCH /admin/stock`                                                 | `stock:write`     | ambos    | `changes[{ id, version, stock }]` en una sola transacción                         | [Catálogo e inventario](../modulos/admin/catalogo-e-inventario.md)   |
| `GET /admin/orders`                                                  | `orders`          | ambos    | Pedidos paginados (50), `status` opcional, con `availableActions`                 | [Estados e historial](../modulos/pedidos/estados-e-historial.md)     |
| `GET, POST /admin/whatsapp/channels`                                 | `whatsapp:config` | ADMIN    | Números de WhatsApp (listar, agregar)                                             | [WhatsApp](../modulos/whatsapp/README.md)                            |
| `PUT /admin/whatsapp/channels/:id`                                   | `whatsapp:config` | ADMIN    | Editar con `version` (modo, número de la tienda, textos)                          | [WhatsApp](../modulos/whatsapp/README.md)                            |
| `POST /admin/whatsapp/channels/:id/test`                             | `whatsapp:config` | ADMIN    | Consulta el número en Meta y actualiza nombre y número visible                    | [WhatsApp](../modulos/whatsapp/README.md)                            |
| `GET /admin/whatsapp/conversations[/:id]`                            | `whatsapp:inbox`  | ambos    | Bandeja (`filter=handoff\|all`, `q`, `page`; 20) y detalle con historial          | [WhatsApp](../modulos/whatsapp/README.md)                            |
| `POST /admin/whatsapp/conversations/:id/(reply\|release\|take-over)` | `whatsapp:inbox`  | ambos    | Responder (ventana de 24 h), devolver al asistente o tomar el chat; con `version` | [WhatsApp](../modulos/whatsapp/README.md)                            |
| `GET /admin/orders/:id/history`                                      | `orders`          | ambos    | Historial de transiciones                                                         | [Estados e historial](../modulos/pedidos/estados-e-historial.md)     |
| `PATCH /admin/orders/:id`                                            | `orders`          | ambos    | Cambio manual de estado                                                           | [Estados e historial](../modulos/pedidos/estados-e-historial.md)     |
| `GET /admin/restock`                                                 | `restock`         | ADMIN    | Suscripciones y avisos; filtros `status`, `delivery`, `q`; conteos por estado     | [Restock](../modulos/pedidos/restock-y-notificaciones.md)            |
| `POST /admin/restock/retry`                                          | `restock`         | ADMIN    | Reintenta un aviso (`notificationId`, `force`)                                    | [Restock](../modulos/pedidos/restock-y-notificaciones.md)            |
| `POST /admin/restock/retry-failed`                                   | `restock`         | ADMIN    | Reintenta todos los avisos listos                                                 | [Restock](../modulos/pedidos/restock-y-notificaciones.md)            |
| `GET /admin/finances/dashboard`                                      | `finances`        | ADMIN    | Indicadores y tabla de márgenes                                                   | [Finanzas](../modulos/admin/finanzas.md)                             |
| `GET/PUT /admin/finances/settings`                                   | `finances`        | ADMIN    | Umbral de margen bajo con `version` (409 si cambió)                               | [Finanzas](../modulos/admin/finanzas.md)                             |
| `PATCH /admin/finances/products/:id`                                 | `finances`        | ADMIN    | Guardar costo y precio de un producto                                             | [Finanzas](../modulos/admin/finanzas.md)                             |
| `GET/PUT /admin/finances`                                            | `finances`        | ADMIN    | Contrato anterior de costos (paginado de 50); el frontend actual ya no lo usa     | [Finanzas](../modulos/admin/finanzas.md)                             |
| `GET /admin/users`                                                   | `roles`           | ADMIN    | Usuarios paginados; `status=all\|pending\|active\|disabled` y conteos             | [Usuarios y perfil](../modulos/admin/usuarios-y-perfil.md)           |
| `POST /admin/users`                                                  | `roles`           | ADMIN    | Invitar usuario `{ email, role }` (201, queda `PENDING`)                          | [Usuarios y perfil](../modulos/admin/usuarios-y-perfil.md)           |
| `POST /admin/users/:id/invitation`                                   | `roles`           | ADMIN    | Reenviar invitación                                                               | [Usuarios y perfil](../modulos/admin/usuarios-y-perfil.md)           |
| `DELETE /admin/users/:id`                                            | `roles`           | ADMIN    | Cancelar invitación pendiente                                                     | [Usuarios y perfil](../modulos/admin/usuarios-y-perfil.md)           |
| `PUT /admin/users/:id/role`                                          | `roles`           | ADMIN    | Cambiar rol (no el propio)                                                        | [Usuarios y perfil](../modulos/admin/usuarios-y-perfil.md)           |
| `PUT /admin/users/:id/status`                                        | `roles`           | ADMIN    | `ACTIVE` o `DISABLED` (no el propio ni desde `PENDING`)                           | [Usuarios y perfil](../modulos/admin/usuarios-y-perfil.md)           |
| `POST /admin/users/:id/password-link`                                | `roles`           | ADMIN    | Enlace para establecer contraseña (solo `ACTIVE`)                                 | [Usuarios y perfil](../modulos/admin/usuarios-y-perfil.md)           |
| `POST /admin/invitation/accept`                                      | `invitation`      | invitado | Activa el perfil pendiente tras confirmar el correo                               | [Usuarios y perfil](../modulos/admin/usuarios-y-perfil.md)           |
| `POST /admin/images`                                                 | `images`          | ADMIN    | Binario JPEG/PNG/WebP, máximo 5 MiB (201)                                         | [Multimedia](../modulos/admin/multimedia.md)                         |
| `DELETE /admin/images/:id`                                           | `images`          | ADMIN    | Marca el archivo para borrado asíncrono (202)                                     | [Multimedia](../modulos/admin/multimedia.md)                         |

## Cómo añadir un endpoint

1. Definir el contrato Zod en `_shared/contracts.ts` (o el archivo del dominio).
2. Añadir la rama en `handler.ts`. Si es `/v1/admin/*`, registrar el permiso en `adminPermission()`: sin esa entrada la ruta responde 403.
3. Cubrir el permiso en `tests/admin-access.test.ts` y el comportamiento en `tests/integration.ts`.
4. Actualizar esta tabla y la página de la funcionalidad correspondiente.
