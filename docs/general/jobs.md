# Worker `jobs` y tareas programadas

Las tareas periódicas viven en una segunda Edge Function, `supabase/functions/jobs/index.ts`. No hay Vercel Cron ni Route Handlers en Next.js: la programación la hace **pg_cron** dentro de PostgreSQL.

```text
pg_cron 'lowkey-jobs' (* * * * *, cada minuto)
  └─ SELECT public.lowkey_run_jobs()             # migración 202610150003_jobs
       └─ pg_net POST <lowkey_jobs_url>           # URL y secreto leídos de Vault
            Authorization: Bearer <lowkey_job_secret>
            └─ Edge Function jobs
```

## Autenticación

- Solo acepta `POST`. Cualquier otro método, la falta de `JOB_SECRET` o un `Authorization` distinto de `Bearer <JOB_SECRET>` devuelve 401.
- La comparación se hace sobre el hash de ambos valores para no depender de una comparación de cadenas directa.
- El secreto vive en dos sitios que deben coincidir: el secreto `JOB_SECRET` de la función y `lowkey_job_secret` en Vault. `npm run supabase:deploy` actualiza ambos.

## Qué hace cada ejecución

| Paso                  | Detalle                                                                                                                                                                                                                      | Límite por llamada | Documentación                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------- |
| Expirar pedidos       | `ShopService.expire()`: pedidos `PENDING_PAYMENT` vencidos pasan a `CANCELLED` con origen `EXPIRATION` y devuelven stock. Ignora los 409.                                                                                    | 100 pedidos        | [Expiración y stock](../modulos/pedidos/expiracion-y-stock.md) |
| Limpiar rate limits   | Borra filas de `RateLimit` con `expiresAt` pasado                                                                                                                                                                            | sin límite         | [API](./api.md#comportamiento-común)                           |
| Avisos de restock     | `DeliverRestockNotificationsUseCase` envía con Resend. Solo si hay `RESEND_API_KEY`, `RESEND_FROM` y `SITE_URL` con `https://`.                                                                                              | 25 avisos          | [Restock](../modulos/pedidos/restock-y-notificaciones.md)      |
| Limpieza de imágenes  | `cleanMedia()` borra de Storage archivos temporales vencidos o pendientes de borrado. Solo si `MEDIA_CLEANUP_ENABLED=true`.                                                                                                  | 25 archivos        | [Multimedia](../modulos/admin/multimedia.md)                   |
| Asistente de WhatsApp | `createWhatsAppBot().sweep()`: procesa mensajes entrantes que el webhook no terminó (más de 1 min) y envía o reintenta respuestas en cola con backoff. Un fallo se registra (`whatsapp.sweep.failed`) y no detiene el resto. | 25 conversaciones  | [WhatsApp](../modulos/whatsapp/README.md)                      |

Sin configuración de correo, `sent` es `null` y la cola se conserva hasta que se configure. Un fallo en la limpieza de imágenes se registra (`media.cleanup.failed`) pero no detiene el resto.

Respuesta: `{ expired, sent, media, chat }`. En los logs queda una línea `{"event":"jobs.completed", expired, media, sent, chat, mailConfigured}`.

### Sonda de despliegue

`POST` con cuerpo `{ "probe": true }` no ejecuta tareas: hace una consulta dentro de una transacción Prisma y devuelve el estado TLS de `pg_stat_ssl`. La usa `scripts/deploy-supabase.mjs` antes de activar el cron.

## Activación

`npm run supabase:deploy` (ver [Despliegue y entorno](./despliegue-y-entorno.md)):

1. Publica secretos y las funciones `api` y `jobs`.
2. Comprueba `GET /v1/categories` y la sonda de `jobs`. Si alguna falla, **no activa el cron**.
3. Crea las extensiones `pg_cron` y `pg_net`, guarda `lowkey_jobs_url` y `lowkey_job_secret` en Vault y programa `lowkey-jobs` cada minuto.

## Operación y diagnóstico

```sql
-- últimas ejecuciones del cron
SELECT status, return_message, start_time
FROM cron.job_run_details ORDER BY start_time DESC LIMIT 10;

-- respuestas HTTP de pg_net
SELECT status_code, content, created FROM net._http_response ORDER BY created DESC LIMIT 10;

-- pausar o reanudar
SELECT cron.unschedule('lowkey-jobs');
SELECT cron.schedule('lowkey-jobs', '* * * * *', 'SELECT public.lowkey_run_jobs()');
```

- `Lowkey job secrets are not configured`: faltan los secretos en Vault; volver a ejecutar `npm run supabase:deploy`.
- 401 en `net._http_response`: `JOB_SECRET` y Vault no coinciden.
- Ejecución manual: `curl -X POST -H "Authorization: Bearer $JOB_SECRET" https://<proyecto>.supabase.co/functions/v1/jobs`.
- Los logs de la función se consultan en el panel de Supabase (Edge Functions → `jobs`).

## Pruebas

- Expiración e historial: `tests/integration.ts` y `tests/order-state.test.ts`.
- Entrega de avisos: `tests/restock-email.test.ts`, `tests/restock-delivery-policy.test.ts` (proveedor simulado; no envían correos reales).
- Limpieza de imágenes: `tests/media.test.ts` y `tests/media-integration.ts`.
