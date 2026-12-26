# Pruebas

Todas las pruebas viven en `tests/`. Hay tres niveles, cada uno con su comando:

| Nivel       | Comando                    | Motor                                 | Qué necesita                                                                         |
| ----------- | -------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------ |
| Unitarias   | `npm run test:unit`        | `tsx --test` (runner nativo de Node)  | Nada; no tocan red ni base de datos                                                  |
| Integración | `npm run test:integration` | `deno test` sobre PostgreSQL real     | PostgreSQL local en `127.0.0.1:55439` o `TEST_DATABASE_URL` local                    |
| Navegador   | `npm run test:browser`     | Playwright (Chromium, canal `chrome`) | Google Chrome instalado; Playwright levanta su propio servidor (no hace falta `dev`) |

Comprobaciones estáticas que acompañan a las pruebas: `npm run lint`, `npm run check-types`, `npm run check:edge` (`deno check` de `api` y `jobs`), `npm run db:validate` y `npm run build`.

El hook `pre-commit` ejecuta `npm test` (= unitarias) y `lint-staged`. Ver [Calidad y flujo de commits](./calidad-y-commits.md).

## Unitarias

La lista de archivos está fija en el script `test:unit` de `package.json`: **un archivo nuevo no se ejecuta hasta añadirlo ahí**.

| Archivo                           | Módulo      | Cubre                                                                        |
| --------------------------------- | ----------- | ---------------------------------------------------------------------------- |
| `domain.test.ts`                  | Pedidos     | Enlace de WhatsApp, normalización de variantes, estados y precio en servidor |
| `request-body.test.ts`            | Transversal | Lector de cuerpo acotado (JSON 200 000 B, imágenes 5 MiB)                    |
| `postgres-tls.test.ts`            | Transversal | Configuración TLS de PostgreSQL y CA                                         |
| `admin-access.test.ts`            | Admin       | Matriz ruta/método → permiso y rol                                           |
| `admin-users.test.ts`             | Admin       | Política de contraseñas, alta con rollback y reenvío de enlaces              |
| `inventory.test.ts`               | Admin       | Borradores de stock, contrato masivo y escrituras con `version`              |
| `media.test.ts`                   | Admin       | Subida, compresión y limpieza de multimedia                                  |
| `finances.test.ts`                | Admin       | Cálculo de márgenes y umbral                                                 |
| `catalog-filters.test.ts`         | Catálogo    | Filtros, búsqueda y orden                                                    |
| `check-stock.test.ts`             | Ficha       | Disponibilidad por variante                                                  |
| `cart.test.ts`                    | Ficha       | Bolsa en el navegador                                                        |
| `order-state.test.ts`             | Pedidos     | Máquina de estados y acciones disponibles                                    |
| `restock-form.test.ts`            | Pedidos     | Formulario «Avísame»                                                         |
| `restock-subscription.test.ts`    | Pedidos     | Alta, reactivación y baja de suscripciones                                   |
| `restock-email.test.ts`           | Pedidos     | Plantilla HTML y cabeceras `List-Unsubscribe`                                |
| `restock-delivery-policy.test.ts` | Pedidos     | Reintentos, ventana de idempotencia y `force`                                |
| `restock-admin.test.ts`           | Pedidos     | Filtros, avisos y confirmación de reintentos del panel de restock            |
| `product-assistant.test.ts`       | Admin       | Borrador con IA: fallos del proveedor, datos sin fuente, SKU y contratos     |
| `whatsapp-bot.test.ts`            | WhatsApp    | Firma de Meta, normalización, límites, política de estados, gateway y router |

## Integración

`scripts/test-integration.mjs`:

1. Rechaza cualquier host distinto de `localhost`/`127.0.0.1`.
2. Crea una base `lowkey_test_<aleatorio>`.
3. `scripts/test-database.mjs` aplica todas las migraciones de `prisma/migrations`.
4. `deno test tests/integration.ts` (incluye `media-integration.ts`, `payments-integration.ts` y `whatsapp-integration.ts`): reservas atómicas, expiración, concurrencia, cola de avisos, RLS con roles reales y endpoints de `api` con Auth simulado.
5. Elimina la base con `DROP DATABASE … WITH (FORCE)`, aunque fallen las pruebas.

Contenedor de ejemplo (la contraseña coincide con la URL por defecto del script):

```bash
docker run -d --name lowkey-test-db -p 55439:5432 -e POSTGRES_PASSWORD=local-test-only postgres:15
```

Nunca apuntar `TEST_DATABASE_URL` a una base remota; el script lo impide.

## Navegador (Playwright)

`tests/playwright.config.ts` levanta dos servidores:

- `tests/auth-fixture.mjs` en `127.0.0.1:55440`: un Supabase Auth simulado (solo para pruebas).
- `npm run dev -- --port 3102` con `NEXT_TEST_DIST_DIR=build/browser-tests`, para no chocar con un `next dev` abierto en el puerto 3000.

Las llamadas a la API se interceptan con respuestas controladas: estas pruebas no crean pedidos reales ni equivalen a una compra en la nube.

| Archivo                             | Módulo   | Recorridos                                                         |
| ----------------------------------- | -------- | ------------------------------------------------------------------ |
| `storefront.browser.spec.ts`        | Catálogo | Navegación y maquetado en varios anchos                            |
| `loader.browser.spec.ts`            | Catálogo | Skeleton del catálogo, movimiento reducido, reintento del loader   |
| `shop.browser.spec.ts`              | Pedidos  | Catálogo → bolsa → recibo de pedido; rechazo de anónimos en admin  |
| `pdp-variants.browser.spec.ts`      | Ficha    | Selector de variantes, alerta de stock, variantes archivadas       |
| `admin-auth.browser.spec.ts`        | Admin    | Protección SSR, permisos de OPERATOR y ADMIN                       |
| `password-recovery.browser.spec.ts` | Admin    | Recuperación de contraseña con PKCE                                |
| `admin-dashboard.browser.spec.ts`   | Admin    | Dashboard y navegación móvil con teclado                           |
| `admin-modals.browser.spec.ts`      | Admin    | Editores en modal                                                  |
| `admin-users.browser.spec.ts`       | Admin    | Alta de usuarios y cambio de contraseña propio                     |
| `inventory.browser.spec.ts`         | Admin    | Matriz de inventario, borradores y conflictos                      |
| `media.browser.spec.ts`             | Admin    | Carga múltiple, orden, portada y errores                           |
| `product-assistant.browser.spec.ts` | Admin    | Fotos y notas → borrador → guardado; errores y móvil               |
| `finances.browser.spec.ts`          | Admin    | Precios, umbral y protección por rol                               |
| `orders.browser.spec.ts`            | Pedidos  | Transiciones manuales, historial, conflictos, filtros y paginación |
| `space-errors.browser.spec.ts`      | Admin    | 404 y 401 que no revelan rutas internas                            |

Ejecutar un solo archivo: `npx playwright test --config tests/playwright.config.ts tests/orders.browser.spec.ts`.

## Pruebas contra la nube

No forman parte de la suite y modifican datos reales; revisar el destino antes de ejecutarlas:

- `node scripts/smoke-cloud.mjs`: permisos y compra con usuarios y filas temporales que elimina al terminar. No envía correos.
- `node scripts/verify-cloud.mjs` (solo lectura: migraciones aplicadas y estado de la base) y `node scripts/verify-postgres-tls.mjs` (TLS de PostgreSQL).

## Qué ejecutar antes de una PR

```bash
npm run lint && npm run check-types && npm run test:unit && npm run check:edge && npm run build
npm run test:integration   # si cambia el esquema, service.ts o la API
npm run test:browser       # si cambia la interfaz
```
