# Usuarios y Mi perfil

> Tickets: **ADM-02** (extensión) y **ADM-06** (invitaciones y estados) · Módulo: [Administración](./README.md)

Alta y gestión de cuentas administrativas sin entrar a Supabase, y autoservicio de contraseña para cada usuario.

## Usuarios (`/140210/usuarios`)

Requiere ADMIN activo (permiso `roles`).

- Lista los perfiles administrativos con su correo, en páginas de 25, con filtro por estado: _Todos · Pendientes · Activos · Desactivados_ con su conteo.
- **Invita** cuentas ADMIN u OPERATOR con correo y rol. La cuenta nunca se crea confirmada: queda **Pendiente** y sin acceso hasta que la persona abre el enlace del correo. Así se comprueba que el correo existe.
- Un correo ya confirmado devuelve **409**: nunca se sobrescriben credenciales ni permisos al invitar. Invitar de nuevo un correo pendiente también devuelve 409 y conserva la cuenta: se usa «Reenviar invitación».
- El primer ADMIN de un entorno se crea con `scripts/bootstrap-admin.mjs` (o `setup-admin.mjs`), directamente como `ACTIVE`.

### Estados

`AdminProfile.status` es la fuente de verdad (enum `AdminUserStatus`).

| Estado                                   | Badge                               | Acceso | Acciones de la tarjeta                                                      |
| ---------------------------------------- | ----------------------------------- | ------ | --------------------------------------------------------------------------- |
| `PENDING`                                | Pendiente de confirmación (warning) | No     | Guardar rol · Reenviar invitación · Cancelar invitación                     |
| `PENDING` con `invitedAt` de más de 24 h | Invitación vencida (danger)         | No     | Igual que pendiente; «Reenviar invitación» se muestra como acción principal |
| `ACTIVE`                                 | Activo (success)                    | Sí     | Guardar rol · Enviar enlace de contraseña · Desactivar                      |
| `DISABLED`                               | Desactivado (neutral)               | No     | Guardar rol · Reactivar                                                     |

Transiciones (`supabase/functions/_shared/admin-users/domain/AdminUserStatusPolicy.ts`):

- `PENDING → ACTIVE` **solo** al confirmar desde el enlace. Un ADMIN no puede activar a mano una cuenta pendiente (409).
- `ACTIVE ↔ DISABLED` las hace un ADMIN. Desactivar retira el acceso de inmediato, incluso con la sesión abierta.
- `PENDING →` eliminada al cancelar la invitación: se borra la cuenta de Auth y el perfil cae por `ON DELETE CASCADE`. Solo aplica a pendientes; una cuenta confirmada se desactiva.
- Nadie modifica su propio rol ni su acceso. La tarjeta propia («(tú)») muestra el motivo y deshabilita las acciones.
- El vencimiento (`INVITATION_TTL_HOURS = 24`) es el del enlace de Supabase. Una invitación vencida no se borra sola: el ADMIN decide reenviar o cancelar.

Cada tarjeta muestra el significado del estado en una línea y la fecha relevante («Invitado el …» o «Confirmó el …», horario de Ciudad de México). Las acciones que cambian el acceso piden confirmación; desactivar y cancelar usan el tono de peligro.

### Flujo de invitación

1. El ADMIN invita → `auth.admin.inviteUserByEmail` crea la cuenta de Auth y envía la plantilla `supabase/templates/invite.html` → se guarda el perfil `PENDING` con `invitedAt`.
2. La persona abre `…/140210/auth/confirm?token_hash=…&type=invite` → `verifyOtp({ type: "invite" })` confirma el correo → la ruta llama a `POST /admin/invitation/accept` con la sesión nueva → el perfil pasa a `ACTIVE` con `confirmedAt`.
3. Redirige a `/140210/restablecer?invitacion=1` («Crea tu contraseña»). Al guardar, cierra sesión y pide entrar.
4. Si el enlace venció o ya se usó, redirige a `/140210/login?enlace=invitacion`, que pide al administrador reenviar la invitación.

«Reenviar invitación» vuelve a llamar a `inviteUserByEmail` y actualiza `invitedAt`. Si la cuenta ya había confirmado pero la activación no llegó a ejecutarse (por ejemplo, se cerró la pestaña), el reenvío la activa en lugar de enviar otro correo.

### Límites de envío

Un correo por cuenta y tipo cada 60 segundos, persistente en `RateLimit` (`admin-invitation:<id>` y `admin-password-link:<id>`). La invitación inicial ya consume el primer turno. Clics concurrentes reservan un solo envío.

### Fallos parciales

- Si falla guardar el perfil, se elimina la cuenta recién invitada. Si también falla esa limpieza, se registra `admin_user_cleanup_required` con el UUID para repararla a mano.
- Si Supabase no puede enviar la invitación, no se guarda el perfil y la interfaz muestra el error. «Invitación enviada» no garantiza que el correo llegue al buzón.

## Mi perfil (`/140210/perfil`)

Disponible para ambos roles (permiso `session`).

- Muestra el correo y el rol propios.
- Cambio de contraseña verificando la actual. La nueva debe tener de 12 a 128 caracteres y cumplir las reglas adicionales de Supabase. Al guardar, la sesión actual sigue abierta, se muestra «Contraseña cambiada correctamente.» y se cierran las sesiones en otros dispositivos (`signOut({ scope: "others" })`).
- No hay cambio obligatorio de contraseña después del primer login.

## Contratos API

Prefijo: `/functions/v1/api/v1`. Esquemas Zod en `supabase/functions/_shared/contracts.ts` (`inviteUserInput`, `changeRoleInput`, `changeStatusInput`, `usersQuery`).

| Método y ruta                                                 | Permiso    | Descripción                                                                               |
| ------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------- |
| `GET /admin/me`                                               | session    | Perfil del usuario actual (lo usa `requireAdmin`)                                         |
| `GET /admin/users?page&status=all\|pending\|active\|disabled` | roles      | Usuarios con correo, `status`, `invitedAt`, `confirmedAt`, `invitationExpired` y `counts` |
| `POST /admin/users` `{ email, role }`                         | roles      | Invitar; 201 con `status: "PENDING"`                                                      |
| `POST /admin/users/:id/invitation`                            | roles      | Reenviar invitación (solo `PENDING`; 429 en enfriamiento)                                 |
| `DELETE /admin/users/:id`                                     | roles      | Cancelar invitación (solo `PENDING`, 409 en otro caso)                                    |
| `PUT /admin/users/:id/role` `{ role }`                        | roles      | Cambiar rol (no el propio)                                                                |
| `PUT /admin/users/:id/status` `{ status }`                    | roles      | `ACTIVE` o `DISABLED`; nunca desde `PENDING` ni sobre la propia cuenta                    |
| `POST /admin/users/:id/password-link`                         | roles      | Enlace de contraseña (solo `ACTIVE`)                                                      |
| `POST /admin/invitation/accept`                               | invitation | Lo llama `/auth/confirm` con la sesión del invitado; exige correo confirmado              |

`invitation` no lo otorga ningún rol: `administrator()` lo acepta solo para perfiles `PENDING` o `ACTIVE` (idempotente) en esa ruta. ADM-06 retiró `GET/PUT /admin/roles`.

Los enlaces de contraseña usan la plantilla de recuperación (`supabase/templates/recovery.html`). Ver [Autenticación y acceso](./autenticacion-y-acceso.md#recuperación-de-contraseña).

## Código

| Pieza                   | Ubicación                                                                                                                        |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Pantalla                | `src/components/admin/UsersWorkspace.tsx` (orquesta carga, filtro, paginación y mensajes)                                        |
| Módulo web              | `src/modules/admin-users/` (`domain/user-status.ts`, `ui/UserCard.tsx`, `InviteUserForm`, `UserStatusBadge`, `UserStatusFilter`) |
| Reglas de estado        | `supabase/functions/_shared/admin-users/domain/AdminUserStatusPolicy.ts`                                                         |
| Casos de uso            | `supabase/functions/_shared/admin-users/application/*UseCase.ts`                                                                 |
| Auth y límites de envío | `supabase/functions/_shared/admin-users/infra/AuthGateway.ts`, `DeliveryReservation.ts`                                          |
| Confirmación del enlace | `src/app/(admin)/admin/auth/confirm/route.ts`                                                                                    |
| Política de contraseñas | `supabase/functions/_shared/password-policy.ts`                                                                                  |
| Cambio de contraseña    | `changePassword` en `src/server/auth/actions.ts`; Mi perfil en `ProfilePasswordForm.tsx`                                         |

## Despliegue

1. Copiar `supabase/templates/invite.html` a _Authentication → Email Templates → Invite user_ y `recovery.html` a **Reset Password** en cada entorno. Sin esa plantilla, el enlace por defecto de Supabase no pasa por `/140210/auth/confirm` y la cuenta se queda pendiente aunque el correo se confirme (el ADMIN la activaría con «Reenviar invitación»).
2. Confirmar que _Mailer OTP expiry_ sigue en 24 h; si cambia, ajustar `INVITATION_TTL_HOURS`.
3. Migración `202612060001_admin_user_status`: cambia `active` por `status` (los perfiles activos quedan `ACTIVE`, los inactivos `DISABLED`, con `confirmedAt = createdAt`). Como cambia el contrato de `/admin/me`, pausar las escrituras del panel, ejecutar `npm run db:deploy` y `npm run db:generate`, y publicar la API y Next.js **de la misma revisión** (Edge Functions primero).
4. Verificar en staging: invitar un correo real, comprobar que no puede entrar mientras está pendiente, confirmar, crear contraseña y entrar; invitar un correo inexistente y ver la invitación vencida al día siguiente.

## Pruebas

- `tests/admin-users.test.ts`: invitar, conflicto con correo confirmado o pendiente, rollback, reenviar y enfriamiento, cancelar, aceptar (idempotente, exige correo confirmado), estados, rol y enlace de contraseña.
- `tests/admin-user-status.test.ts`: transiciones, vencimiento y etiquetas de estado (texto, tono e ícono).
- `tests/admin-users.browser.spec.ts`: invitar, filtros, invitación vencida, reenviar, cancelar, desactivar, reactivar, guardar rol y el enlace de invitación hasta «Crea tu contraseña».
- `tests/integration.ts`: autorización HTTP de cada ruta, ciclo de invitación contra PostgreSQL desechable y Auth simulado.

La entrega real de correo solo se comprueba en staging.

## Decisiones

- **Estado explícito** en lugar de derivarlo de Auth: se filtra en la base y las reglas viven en una sola política.
- **Plantilla de Supabase Auth** para la invitación (como la de recuperación), sin código de envío propio.
- **Login con teléfono fuera de alcance.** Requeriría Supabase Phone Auth con un proveedor de SMS o WhatsApp (por ejemplo Twilio), con costo por mensaje. Se evaluará en una fase futura; no se guarda teléfono en el perfil.
- Sin borrado automático de invitaciones ni búsqueda por correo por ahora.
