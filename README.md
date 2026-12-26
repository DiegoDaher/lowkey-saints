# Lowkey Saints

Tienda de ropa con catálogo, filtros, variantes, bolsa, pedidos mediante enlace WhatsApp y administración de inventario y finanzas. Desarrollo Web Integral, **10A BIS**, noviembre de 2026.

## Arquitectura real

Next.js 16.3.6 y React 19 presentan la interfaz. Una API REST en **Supabase Edge Functions**, escrita en TypeScript para Deno, utiliza Prisma 7 y PostgreSQL. Supabase proporciona Auth y Storage; el worker de reposición contiene integración con Resend. El checkout web usa un enlace `wa.me`. Un asistente sobre WhatsApp Cloud API atiende el chat de la tienda con menús, aparta pedidos y pasa a una persona lo que no resuelve ([docs](docs/modulos/whatsapp/README.md)).

```mermaid
flowchart LR
  U[Navegador] -->|HTTPS| N[Next.js en Vercel]
  U -->|HTTPS JSON| A[API en Supabase Edge Functions]
  U -->|HTTPS| H[Supabase Auth]
  A -->|Validar token| H
  A -->|Prisma y pg — TLS verificado| DB[(PostgreSQL)]
  A --> S[Supabase Storage]
  J[Worker jobs] --> DB
  J -->|HTTPS — sujeto a configuración| R[Resend]
```

Frontend: **https://lowkey-saints.vercel.app**. El estado funcional se registra en [el informe](docs/seguridad-apis.md). Una publicación exitosa no demuestra todos los flujos.

## Documentación

Toda la documentación técnica está en [docs/](docs/README.md):

- [Módulos](docs/modulos/README.md): catálogo, ficha de producto, administración y pedidos, cada uno con sus páginas por funcionalidad.
- [API REST](docs/general/api.md), [worker `jobs`](docs/general/jobs.md), [pruebas](docs/general/pruebas.md) y [despliegue y entorno](docs/general/despliegue-y-entorno.md).
- [Arquitectura](docs/general/arquitectura.md) y [base de datos](docs/general/base-de-datos.md).

## Equipo

| Integrante                       | Módulos                                        |
| -------------------------------- | ---------------------------------------------- |
| Adriana Colín Múñoz              | Landing, catálogo, filtros y Completa el look  |
| Manuel Alejandro Hernández Rubio | Ficha de producto, variantes y carrito lateral |
| Michelle Córdova Torres          | Administración, inventario y finanzas          |
| Diego Daher Díaz Contreras       | Pedidos WhatsApp, automatización y reposición  |

## Configurar y ejecutar

Copiar `.env.example` a `.env`, completar valores privados fuera de Git y ejecutar `npm ci` y `npm run dev`. La web abre en `http://localhost:3000`; requiere una API de Supabase configurada. Revisar destino y respaldo antes de ejecutar migraciones.

| Entorno              | Variables y responsabilidad                                                                                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Next.js y Vercel     | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (públicas); `SITE_URL` y `WHATSAPP_PHONE` (servidor).                                                                           |
| Edge Functions       | `APP_DATABASE_URL`, `ALLOWED_ORIGINS`, `RATE_LIMIT_SECRET`, `WHATSAPP_PHONE`, `SITE_URL`; bot: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`. Secretos solo en servidor. |
| Worker               | `JOB_SECRET`, `RESEND_API_KEY`, `RESEND_FROM`, `SITE_URL`, `MEDIA_CLEANUP_ENABLED`. Revisar cola antes de habilitar correos.                                                                       |
| Administración local | `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_SECRET_KEY`; nunca incluirlos en el build del frontend.                                                   |

Detalle de cada variable, orden de despliegue y reversión: [Despliegue y entorno](docs/general/despliegue-y-entorno.md).

`.vercelignore` excluye `.env*`, documentación, copias de trabajo, clientes generados y scripts del paquete del frontend. Las dos variables públicas también quedaron configuradas en Production de Vercel para futuros despliegues.

## Pruebas

```bash
npm run test:unit
npm run check:edge
npm run check-types
npm run lint
npm run build
npm run test:integration   # PostgreSQL local en 127.0.0.1:55439
npm run test:browser       # Playwright levanta su propio servidor en el puerto 3102
```

Las pruebas de navegador usan respuestas controladas para catálogo y pedidos. No equivalen a una compra en nube. Integración crea y elimina una base temporal únicamente en PostgreSQL local. Mapa de pruebas por módulo: [Pruebas](docs/general/pruebas.md).

## Estado de la práctica

| Requisito                  | Estado                    | Evidencia                                                          | Pendiente                         |
| -------------------------- | ------------------------- | ------------------------------------------------------------------ | --------------------------------- |
| Diagnóstico y arquitectura | IMPLEMENTADO              | Código, diagrama y captura local                                   | Mantener documentación            |
| Dos servicios web          | IMPLEMENTADO              | API propia 200 y Supabase Auth real; cloud.json                    | Catálogo remoto vacío             |
| Autorización               | IMPLEMENTADO              | Finanzas: anónimo 401, ADMIN 200, OPERATOR 403                     | Ampliar cobertura                 |
| Límite del cuerpo          | IMPLEMENTADO y publicado  | 32 pruebas; before-after.json; commit 1f8d450; backend-deploy.json | Ampliar pruebas HTTP locales      |
| Frontend en Vercel         | IMPLEMENTADO y verificado | HTTP 200, CORS permitido, redirección y TLS; publication.json      | Catálogo remoto vacío             |
| HTTPS Supabase             | IMPLEMENTADO y verificado | TLS 1.3; certificado validado                                      | Repetir control de vigencia       |
| TLS PostgreSQL             | IMPLEMENTADO y verificado | CA válida, TLS 1.3 en api y jobs, rechazo de conexión sin TLS      | Mantener vigencia de la CA        |
| Integración local          | IMPLEMENTADO y verificado | Migraciones y suite PostgreSQL aprobadas en contenedor aislado     | Repetir ante cambios de dominio   |
| Word y exposición          | IMPLEMENTADO              | Informe, guion y documento en docs/entregables                     | Revisar conclusiones individuales |
| Cabeceras adicionales      | PROPUESTO                 | Sin configuración explícita en Next.js                             | Evaluar CSP y frame-ancestors     |

La mejora limita JSON a **200 000 bytes** e imágenes a **5 242 880 bytes**, cancela el flujo al exceder el máximo y conserva el contrato de errores. Los límites exactos se aceptan; `Content-Length` no es la única comprobación.

## Orden para cerrar la práctica

1. Revisar informe y evidencias, distinguiendo código, pruebas locales y nube.
2. Mantener la CA y la verificación estricta de PostgreSQL; Enforce SSL está activo en Supabase.
3. Mantener publicación de la API y CORS; revisar Auth y notificaciones por separado.
4. Repetir integración en PostgreSQL desechable cuando cambie el dominio o el esquema.
5. Revisar las cuatro conclusiones propuestas y ensayar el guion de diez minutos.

[Arquitectura](docs/general/arquitectura.md) · [Documentación](docs/README.md) · [Informe](docs/seguridad-apis.md)

Las evidencias (`docs/evidencias/`) y el Word (`docs/entregables/`) se retiraron del árbol en el commit `3e7084f`; se recuperan con `git checkout af30a54 -- docs/evidencias docs/entregables`.

Repositorio: https://github.com/DiegoDaher/lowkey-saints
