# Despliegue y variables de entorno

La aplicación se publica en tres piezas independientes. El orden habitual cuando cambia el esquema es **migraciones → funciones `api`, `jobs` y `whatsapp` → frontend**; si solo cambia la interfaz basta con publicar el frontend.

| Pieza           | Plataforma                        | Cómo se publica                                            |
| --------------- | --------------------------------- | ---------------------------------------------------------- |
| Esquema y datos | Supabase PostgreSQL               | `npm run db:deploy` (Prisma `migrate deploy`)              |
| API y worker    | Supabase Edge Functions (Deno)    | `npm run supabase:deploy`                                  |
| Frontend        | Vercel (proyecto `lowkey-saints`) | `vercel deploy --prod` (ver `scripts/practice-vercel.mjs`) |

Producción: **https://lowkey-saints.vercel.app**. El panel de administración se sirve en `/140210/*`, que `next.config.ts` reescribe internamente a `/admin/*`.

## Variables de entorno

Plantilla: `.env.example`. El archivo `.env` nunca se versiona; `.vercelignore` excluye `.env*`, `docs/`, `scripts/` y `tests/` del paquete del frontend.

### Next.js (local y Vercel)

| Variable                               | Uso                                                                                    |
| -------------------------------------- | -------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | URL del proyecto Supabase; base de la API (`src/lib/api.ts`), Auth y `src/proxy.ts`    |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clave pública (`NEXT_PUBLIC_SUPABASE_ANON_KEY` se acepta por compatibilidad)           |
| `SITE_URL`                             | Origen de confianza para los enlaces de recuperación de contraseña (`src/server/auth`) |
| `WHATSAPP_PHONE`                       | Respaldo del número de contacto si la API no responde (`src/lib/store-contact.ts`)     |
| `NEXT_PUBLIC_PRODUCT_ASSISTANT`        | `true` muestra «Nuevo con IA» en Productos (por defecto oculto)                        |

Las dos `NEXT_PUBLIC_SUPABASE_*` son obligatorias; todas las `NEXT_PUBLIC_*` se incrustan en el build. `SITE_URL` y `WHATSAPP_PHONE` son de servidor: sin la primera falla la recuperación de contraseña. El número de WhatsApp lo da `GET /v1/store/contact` (caché de 5 minutos); `WHATSAPP_PHONE` de Next solo se usa si la API no responde.

### Edge Functions (secretos de Supabase)

`npm run supabase:deploy` los publica desde `.env`. `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase automáticamente.

| Variable                | Función                   | Uso                                                                                                                                        |
| ----------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `APP_DATABASE_URL`      | `api`, `jobs`             | Conexión del rol `lowkey_api` (creada por `scripts/provision-runtime.mjs`)                                                                 |
| `ALLOWED_ORIGINS`       | `api`                     | Orígenes CORS permitidos, separados por comas                                                                                              |
| `RATE_LIMIT_SECRET`     | `api`                     | Clave de los límites de tráfico; sin ella las escrituras devuelven 503                                                                     |
| `WHATSAPP_PHONE`        | `api`                     | Respaldo del enlace `wa.me` mientras no haya número de la tienda en `/140210/whatsapp`; sin ninguno de los dos `POST /orders` devuelve 503 |
| `WHATSAPP_ACCESS_TOKEN` | `whatsapp`, `api`, `jobs` | Token permanente de Meta (System User); `WHATSAPP_ACCESS_TOKEN_<SUFIJO>` para números de otra app                                          |
| `WHATSAPP_APP_SECRET`   | `whatsapp`                | Firma `X-Hub-Signature-256` del webhook de Meta                                                                                            |
| `WHATSAPP_VERIFY_TOKEN` | `whatsapp`                | Verificación `hub.challenge` al registrar el webhook ([Configuración en Meta](../modulos/whatsapp/configuracion-meta.md))                  |
| `SITE_URL`              | `api`, `jobs`             | Redirección de baja y enlaces de los correos (en `jobs` debe ser `https://`)                                                               |
| `JOB_SECRET`            | `jobs`                    | Autenticación del cron (debe coincidir con Vault)                                                                                          |
| `RESEND_API_KEY`        | `jobs`                    | Envío de avisos de restock                                                                                                                 |
| `RESEND_FROM`           | `jobs`                    | Remitente verificado en Resend                                                                                                             |
| `GEMINI_API_KEY`        | `api`                     | [Asistente de productos](../modulos/admin/asistente-de-productos.md); clave de un proyecto sin facturación                                 |
| `AI_PRODUCT_MODEL`      | `api`                     | Modelo de Gemini del asistente; sin él o sin la clave, el borrador devuelve 503                                                            |
| `MEDIA_CLEANUP_ENABLED` | `jobs`                    | `true` activa el borrado de imágenes huérfanas (por defecto `false`)                                                                       |

Si `JOB_SECRET` o `RATE_LIMIT_SECRET` no existen, el script de despliegue genera valores aleatorios y los añade a `.env`.

### Solo administración local (nunca en Vercel ni en el navegador)

| Variable                        | Uso                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------- |
| `DATABASE_URL`                  | Conexión del pooler; base para construir `APP_DATABASE_URL`                     |
| `DIRECT_URL`                    | Conexión directa para Prisma CLI y scripts; usa TLS con `docs/prod-ca-2021.crt` |
| `SUPABASE_ACCESS_TOKEN`         | Token personal para la CLI de Supabase                                          |
| `SUPABASE_PROJECT_REF`          | Referencia del proyecto; debe coincidir con `NEXT_PUBLIC_SUPABASE_URL`          |
| `SUPABASE_SECRET_KEY`           | Clave de servicio para scripts de administración (`setup-admin`, importación)   |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Creación única del primer ADMIN con `node scripts/setup-admin.mjs`              |
| `TEST_DATABASE_URL`             | PostgreSQL local desechable para `npm run test:integration`                     |

## Procedimiento completo

1. `npm run db:validate && npm run db:generate`.
2. Pruebas: ver [Pruebas](./pruebas.md#qué-ejecutar-antes-de-una-pr).
3. Revisar destino y respaldo; `npm run db:deploy`. Nunca usar `migrate reset` ni `--accept-data-loss` contra la nube.
4. Primera vez: `node scripts/provision-runtime.mjs` crea la credencial de `lowkey_api` y la guarda en `.env` sin imprimirla (no rota una existente).
5. `npm run supabase:deploy`: publica secretos, `api` y `jobs`, comprueba `GET /v1/categories` y la sonda de `jobs`, y solo entonces guarda los secretos en Vault y programa el cron. Ver [Worker `jobs`](./jobs.md).
6. Primera vez: `node scripts/setup-admin.mjs` crea el primer ADMIN con `ADMIN_EMAIL` y `ADMIN_PASSWORD` (rechaza reemplazar otro primer administrador). Para dar rol a un usuario que ya existe en Auth: `scripts/bootstrap-admin.mjs`.
7. Publicar el frontend en Vercel con las variables de Next.js configuradas en el entorno Production.
8. Opcional: `node scripts/smoke-cloud.mjs` (usa datos temporales y los borra) y `node scripts/verify-cloud.mjs` (solo lectura).

Cada módulo documenta sus pasos particulares (por ejemplo, la limpieza de multimedia o la configuración de Resend) en la sección «Despliegue» de su README en [docs/modulos](../modulos/README.md).

## Reversión

- **Frontend:** promover el despliegue anterior desde el panel de Vercel (`vercel rollback`).
- **Funciones:** volver a desplegar desde el commit anterior con `npm run supabase:deploy`.
- **Cron:** `SELECT cron.unschedule('lowkey-jobs');` detiene el worker sin tocar las funciones.
- **Migraciones:** no hay migraciones de bajada; una reversión de esquema se hace con una migración nueva.

## TLS

- PostgreSQL exige TLS con verificación estricta de la CA `docs/prod-ca-2021.crt` (Enforce SSL activo en Supabase). La usan `prisma.config.ts`, `_shared/postgres-tls.mjs` y los scripts. **No mover el archivo.**
- Vercel y Supabase sirven HTTPS con sus certificados gestionados.
- Detalles y evidencias: [Arquitectura](./arquitectura.md) e [informe de seguridad](../seguridad-apis.md).
