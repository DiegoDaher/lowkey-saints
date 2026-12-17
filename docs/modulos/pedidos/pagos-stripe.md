# Pago en línea con Stripe (tarjeta y SPEI)

> Módulo: [Pedidos y restock](./README.md) · Rutas: `/bolsa`, `/bolsa/confirmacion` · Estado: implementado, **solo en modo test**

El comprador puede pagar su pedido en Stripe Checkout, con tarjeta o con transferencia SPEI. Un webhook de Stripe concilia el pago y confirma el pedido sin intervención del operador. El flujo por WhatsApp sigue disponible como alternativa.

## Flujo

```text
/bolsa (Pagar en línea + correo)
   │ POST /v1/orders { paymentMethod: "STRIPE", clientEmail }
   ▼
PENDING_PAYMENT, stock reservado 24 h ──▶ Stripe Checkout (checkoutUrl)
   │
   ├─ tarjeta: checkout.session.completed (paid) ─────────────────────▶ CONFIRMED, PAID
   ├─ SPEI:    checkout.session.completed (unpaid) ──▶ AWAITING_TRANSFER (CLABE)
   │              ├─ async_payment_succeeded ─────────────────────────▶ CONFIRMED, PAID
   │              └─ async_payment_failed ────────────────────────────▶ CANCELLED, FAILED
   ├─ abandono: checkout.session.expired ─────────────────────────────▶ CANCELLED
   └─ jobs: reserva vencida ──▶ CANCELLED; expira la sesión y cancela el PaymentIntent
```

- La sesión de Checkout vence al mismo tiempo que la reserva (`expires_at = order.expiresAt`). Stripe exige que quede abierta al menos 30 minutos; si falta menos, la API responde 409.
- Con **SPEI**, el comprador debe transferir antes de que venza la reserva. Al cancelar, el worker cancela el PaymentIntent para que Stripe no acepte una transferencia tardía.
- Si de todos modos llega dinero para un pedido cancelado, el pedido queda `CANCELLED` con `paymentStatus = PAID_AFTER_EXPIRY`. La consola lo marca en rojo y un operador decide si reembolsa desde el Dashboard de Stripe o si atiende el pedido. El stock no se vuelve a reservar automáticamente.
- Si Stripe confirma el pago cuando la reserva ya venció, pero antes de que el worker la cancele, el pedido **sí** se confirma (origen `PAYMENT`). El dinero llegó mientras las piezas seguían apartadas.
- Un pedido Stripe **no se puede confirmar a mano**: la API responde 409 y la consola oculta «Confirmar pago». Sí se puede cancelar; al hacerlo también se libera la sesión en Stripe.

## Decisiones

- **Sin SDK de Stripe.** `StripeGateway` llama a la API REST con `fetch` (form-encoded), igual que `ResendMailer`. `fetch` es inyectable en las pruebas.
- **Firma del webhook con WebCrypto:** HMAC-SHA256 de `t.cuerpo` con `STRIPE_WEBHOOK_SECRET`, comparación en tiempo constante y tolerancia de 5 minutos.
- **Idempotencia:**
  - La sesión se crea con `Idempotency-Key: checkout:<orderId>`, así que reintentar `POST /orders` con la misma clave devuelve la misma sesión.
  - Cada evento del webhook se guarda en `ProcessedStripeEvent` en la misma transacción que el cambio del pedido, así que un reenvío no hace nada.
- **Precios del servidor:** las líneas de Checkout salen de `OrderItem` (centavos MXN), nunca del navegador.

## Contratos API

Prefijo `/functions/v1/api/v1`.

| Método y ruta           | Contrato                                                                                                                                                                                                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /orders`          | Además de los campos de siempre: `paymentMethod` (`WHATSAPP` por defecto, o `STRIPE`) y `clientEmail` (obligatorio con `STRIPE`). Responde también `paymentMethod` y `checkoutUrl`. Devuelve 503 si Stripe o `SITE_URL` no están configurados y 502 si Stripe falla; el pedido queda apartado y se puede reintentar. |
| `GET /orders/:id`       | Público y sin datos personales: `{ id, orderNumber, status, paymentMethod, paymentStatus, totalAmount, expiresAt, paymentInstructionsUrl }`. Lo usa la página de confirmación.                                                                                                                                       |
| `POST /webhooks/stripe` | Solo Stripe. Requiere la cabecera `Stripe-Signature` válida (si no, 400). No aplica el límite por IP, solo el global. Responde `{ received, result }` con `result` = `applied`, `duplicate`, `ignored` o `unknown-order`.                                                                                            |

Eventos que hay que suscribir en Stripe: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` y `checkout.session.expired`.

## Datos

Migración `202612110001_stripe_payments`:

- Campos nuevos en `Order`:
  - `paymentMethod` (`WHATSAPP` por defecto)
  - `paymentStatus` (`UNPAID`, `AWAITING_TRANSFER`, `PAID`, `FAILED` o `PAID_AFTER_EXPIRY`)
  - `clientEmail`, `paidAt`
  - `stripeCheckoutSessionId` y `stripePaymentIntentId`, ambos únicos
  - `paymentInstructionsUrl`
- Valor nuevo `PAYMENT` en `OrderHistorySource`.
- Tabla nueva `ProcessedStripeEvent`, con RLS activada.

Los pedidos existentes quedan como `WHATSAPP`/`UNPAID`; no se toca ningún dato.

## Código

```text
supabase/functions/_shared/payments/
  domain/StripeEventPolicy.ts                 # evento → PAID | AWAITING_TRANSFER | FAILED | EXPIRED | IGNORE
  application/StartStripeCheckoutUseCase.ts   # crea/reabre la sesión y guarda su id
  application/HandleStripeEventUseCase.ts     # aplica el evento al pedido (idempotente)
  infra/StripeGateway.ts                      # adaptador fetch
  infra/verifyStripeSignature.ts
supabase/functions/_shared/service.ts         # applyTransition (orígenes MANUAL/EXPIRATION/PAYMENT) y liberación en Stripe al cancelar
src/modules/orders/ui/components/OrderForm.tsx            # selector de pago y correo
src/modules/orders/ui/components/PaymentConfirmation.tsx  # estado al volver de Stripe
src/app/(store)/bolsa/confirmacion/page.tsx
```

## Configuración

| Variable                      | Dónde           | Uso                                                             |
| ----------------------------- | --------------- | --------------------------------------------------------------- |
| `STRIPE_SECRET_KEY`           | `api` y `jobs`  | `sk_test_…` por ahora. Sin ella, el pago en línea responde 503  |
| `STRIPE_WEBHOOK_SECRET`       | `api`           | `whsec_…` del endpoint (Dashboard) o de `stripe listen` (local) |
| `SITE_URL`                    | `api`           | Base de `success_url` y `cancel_url`                            |
| `NEXT_PUBLIC_ONLINE_PAYMENTS` | Next.js (build) | `true` muestra «Pagar en línea» en `/bolsa`                     |

Requisitos de la cuenta de Stripe:

- La cuenta debe ser de **México**.
- En _Settings → Payment methods_ debe estar activado **Bank transfers** (también en modo test).
- Webhook del entorno desplegado: `https://<proyecto>.supabase.co/functions/v1/api/v1/webhooks/stripe`, con los cuatro eventos de arriba.

## Prueba manual (modo test)

1. Configura `STRIPE_SECRET_KEY` con una clave `sk_test_…` y `NEXT_PUBLIC_ONLINE_PAYMENTS=true`.
2. Ejecuta `stripe listen --forward-to http://127.0.0.1:54321/functions/v1/api/v1/webhooks/stripe` y copia el `whsec_…` que imprime en `STRIPE_WEBHOOK_SECRET`.
3. Prueba con tarjeta: paga con `4242 4242 4242 4242`. Debes volver a `/bolsa/confirmacion` con «¡Pago recibido!» y ver el pedido «Confirmado · Pagado en línea» en la consola.
4. Prueba con SPEI: elige transferencia. La página debe mostrar «Esperando tu transferencia» y el enlace a la CLABE.
   - Simula la llegada de fondos con el botón del Dashboard del PaymentIntent, o con `POST /v1/test_helpers/customers/{cus}/fund_cash_balance`.
   - Al llegar los fondos, el pedido pasa a Confirmado.
5. Prueba el abandono: desde la terminal, `stripe checkout sessions expire <cs_…>` debe cancelar el pedido y devolver el stock.

Pruebas automáticas:

- `tests/stripe-payments.test.ts`: firma, mapeo de eventos, codificación y contrato.
- `tests/payments-integration.ts`, llamado desde `tests/integration.ts`: flujo completo contra PostgreSQL con un gateway falso.

## Pendiente para producción

- Activar la cuenta de Stripe México y cambiar a claves `sk_live_…`, con un webhook propio de producción.
- Definir el proceso de reembolso para `PAID_AFTER_EXPIRY`.
- Correos propios de confirmación al comprador. Hoy solo llegan los recibos de Stripe.
