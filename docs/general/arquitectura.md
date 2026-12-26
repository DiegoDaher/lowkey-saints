# Arquitectura de Lowkey Saints

La interfaz usa Next.js 16 App Router y React. Las páginas viven en `src/app`; los componentes implementan catálogo, ficha, bolsa y administración. `src/proxy.ts` redirige visitantes sin sesión al login. La autorización efectiva se realiza en la API.

`src/lib/api.ts` llama a `/functions/v1/api/v1` en Supabase. No hay Route Handlers de negocio en Next.js. `src/server/db/prisma.ts` reexporta el cliente HTTP; no conecta PostgreSQL. La estructura antigua descrita aquí no representaba el sistema y fue sustituida por este diagnóstico.

```mermaid
flowchart TD
  B[Navegador] -->|HTTPS| V[Next.js en Vercel]
  B -->|HTTPS y JWT para administración| E[Edge Function api en Deno]
  B -->|Correo y contraseña por HTTPS| AUTH[Supabase Auth]
  E -->|getUser del token| AUTH
  E -->|Prisma 7 y pg con TLS| P[(PostgreSQL)]
  E --> ST[Storage product-images]
  C[Cron y Vault] -->|JOB_SECRET| J[Edge Function jobs]
  J --> P
  J -->|HTTPS| R[Resend]
  M[Meta WhatsApp Cloud API] -->|Webhook firmado| W[Edge Function whatsapp]
  W --> P
  W -->|Graph API| M
  J -->|reintentos del bot| M
```

La API valida el token con Auth y consulta `AdminProfile.status` (solo `ACTIVE` tiene acceso) y `role`. ADMIN accede a finanzas y roles; OPERATOR consulta catálogo, modifica existencias y opera pedidos; solo ADMIN modifica catálogo e imágenes. El precio se calcula en servidor y las reservas se guardan en transacciones. RLS y permisos SQL aportan defensa adicional; Prisma no hereda automáticamente la identidad JWT del navegador.

El esquema está en `prisma/schema.prisma` y las migraciones en `prisma/migrations`. El catálogo público (CAT-05) vive en `_shared/catalog` (caso de uso y repositorio Prisma con `select` proyectado). Las funciones comparten contratos Zod, servicio de negocio, lector acotado y notificaciones. El lector acepta hasta 200 000 bytes JSON o 5 MiB de imágenes, cancela el flujo al excederlos y genera `AppError(413)`.

`jobs` expira reservas y procesa la cola de reposición. El código integra Resend con reintentos e idempotencia; su existencia no demuestra entrega de correo. El checkout web sigue generando un enlace `wa.me`. Además, la función `whatsapp` atiende WhatsApp Cloud API: un asistente con menús deterministas aparta pedidos con el mismo caso de uso que la web y pasa a una persona lo que no resuelve. Los números se configuran como datos en `WhatsAppChannel`. Ver [Asistente de WhatsApp](../modulos/whatsapp/README.md).

PostgreSQL usa TLS obligatorio con la CA pública de docs/prod-ca-2021.crt, compartida por api, jobs y clientes administrativos. Se verificó certificado y hostname desde Node y Deno; api y jobs reportan TLS 1.3 en pg_stat_ssl. Supabase tiene Enforce SSL activo y rechaza conexiones sin cifrado. Las pruebas negativas rechazan CA ajena y hostname incorrecto. Prisma CLI también usa la CA con aceptación estricta.

El despliegue trata frontend, API, migraciones y worker por separado. Las entregas que cambian el esquema, como ADM-04, requieren coordinar migraciones y escritores; las actualizaciones de API sin cambios de datos no requieren migrar ni activar Cron. Ver [informe de seguridad](../seguridad-apis.md).

## Detalle por módulo

Cada módulo documenta sus rutas, contratos, datos y operación en [docs/modulos](../modulos/README.md):

- [Ficha de producto](../modulos/ficha-producto/README.md): la bolsa vive solo en el navegador; la disponibilidad y el precio definitivos los decide la API al crear el pedido.
- [Administración](../modulos/admin/README.md): prefijo público `/140210`, multimedia en Storage y finanzas.
- [Pedidos y restock](../modulos/pedidos/README.md): reservas, worker `jobs` y avisos por correo.
- [Asistente de WhatsApp](../modulos/whatsapp/README.md): webhook de Cloud API, máquina de estados, bandeja del equipo y cambio de número desde el admin.

Los componentes compartidos de la tienda que no pertenecen a un módulo viven en `src/shared/ui`.
