# Asistente de WhatsApp (Cloud API)

> Módulo 5 · Responsable: Diego Daher Díaz Contreras · Fase 1 (menús deterministas) implementada

El asistente atiende la cuenta de WhatsApp de la tienda con **WhatsApp Cloud API**. Responde, muestra el catálogo con botones y listas, aparta las prendas con la misma reserva de 24 horas de la web y envía el link de pago de Stripe. Lo hace sin que nadie intervenga.

Cuando no puede resolver algo (reclamo, archivo, texto que no entiende o pago en persona), **pasa el chat a una persona**. Desde ese momento se queda callado en esa conversación. El equipo responde desde **Administración → WhatsApp**.

Los números de teléfono son **datos, no código**. Cada número es una fila de `WhatsAppChannel`, así que se agrega o se cambia desde el admin sin desplegar nada. Ver [Cambiar de número](#cambiar-de-número).

| Página                                           | Qué cubre                                                                |
| ------------------------------------------------ | ------------------------------------------------------------------------ |
| [Configuración en Meta](./configuracion-meta.md) | App de Meta, token permanente, webhook, número de prueba y de producción |

## Principios

- **El asistente nunca decide precio, existencias ni estado de un pedido.**
  - El catálogo usa las mismas reglas que la web (`catalogWhere`, solo variantes con stock).
  - El apartado usa `ShopService.createOrder`, que es el mismo `CreateOrderUseCase` de `POST /v1/orders`.
  - El cobro usa `StartStripeCheckoutUseCase`.
- **Un comprobante en imagen nunca marca un pedido como pagado.** Solo el webhook de Stripe confirma pagos en línea; los pagos en persona los confirma un operador en Órdenes.
- **Antes de apartar se reconfirma.** Si una prenda se agotó entre la bolsa y el apartado, la bolsa se ajusta y se le muestra al cliente antes de cobrar.
- **Transparencia y baja.**
  - El primer mensaje avisa que es un asistente automático y explica cómo darse de baja.
  - `BAJA` o `STOP` detienen los mensajes y `ALTA` los reanuda.
  - Ambos quedan registrados en `WhatsAppContact`.

## Arquitectura

```text
Meta ──POST firmado──▶ Edge Function whatsapp ── verifica X-Hub-Signature-256 (WHATSAPP_APP_SECRET)
     ──GET hub.challenge▶      │                 guarda el mensaje (wamid único → sin duplicados) → 200
                               └─ EdgeRuntime.waitUntil:
                                    HandleInboundMessageUseCase  (un mensaje a la vez, en orden, con lease)
                                      └─ BotRouter → BotStore (catálogo, createOrder, Stripe)
                                      └─ estado + contexto + respuestas en una transacción (outbox)
                                    DeliverOutboxUseCase → WhatsAppCloudGateway → graph.facebook.com
jobs (cada minuto) ── reintenta mensajes sin procesar y respuestas en cola (red de seguridad)
api  ── /v1/admin/whatsapp/* (números y bandeja) · /v1/store/contact · aviso de pago desde el webhook de Stripe
```

- **Webhook único.**
  - Todos los números usan `https://<proyecto>.supabase.co/functions/v1/whatsapp`.
  - El número se identifica por `metadata.phone_number_id` y se busca en `WhatsAppChannel`.
  - Un número desconocido o en modo `OFF` se ignora y responde 200, para que Meta no reintente.
- **Idempotencia.** Las reentregas de Meta se guardan una sola vez gracias a `WhatsAppMessage.wamid`, que es único. La clave del apartado (`holdKey`) sale de la conversación, la versión del carrito, el método y los datos del cliente, así que reprocesar un mensaje devuelve el mismo pedido.
- **Orden y concurrencia.**
  - Cada conversación procesa su mensaje más antiguo primero.
  - El mensaje se reclama con un _lease_ de 2 minutos.
  - El cambio de estado usa un lock optimista (`version`).
  - Si un operador movió el chat mientras tanto, el mensaje se reprocesa.
- **Outbox.**
  - Las respuestas se guardan como `WhatsAppMessage` `OUT/QUEUED` en la misma transacción que el cambio de estado.
  - Un error temporal de Meta (red, 5xx, 429) se reintenta con backoff y no deja que un mensaje posterior se adelante.
  - Un 4xx, por ejemplo fuera de la ventana de 24 h, queda en `FAILED` con el código de Meta.
- **Puerto de mensajería.**
  - `MessagingGateway` (`send`, `markRead`, `phoneNumberInfo`) es independiente del proveedor.
  - `WhatsAppCloudGateway` usa fetch, sin SDK, igual que `StripeGateway` y `ResendMailer`.
  - Cambiar a 360dialog o Twilio sería escribir otro adaptador.

## Estados de la conversación

```text
IDLE ⇄ BROWSING ⇄ VARIANT_SELECT ⇄ CART ──Apartar──▶ (elige pago) ──▶ AWAITING_DETAILS ──▶ PAYMENT_PENDING
  ▲                                         │ pagar en persona / reclamo / archivo / 2 mensajes sin entender
  └──────── operador «Devolver al asistente» o 24 h sin respuesta ◀── HANDOFF
```

| Estado             | Significado                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------ |
| `IDLE`             | Menú principal                                                                             |
| `BROWSING`         | Categorías o lista de prendas                                                              |
| `VARIANT_SELECT`   | Ficha con foto, precio y tallas; o elección de cantidad                                    |
| `CART`             | Bolsa con total estimado, o elección del método de pago                                    |
| `AWAITING_DETAILS` | Pide nombre (si el perfil de WhatsApp no lo trae) o correo (solo para pago en línea)       |
| `PAYMENT_PENDING`  | Pedido apartado y link de Stripe enviado; el webhook de Stripe avisa al chat del resultado |
| `HANDOFF`          | Lo atiende una persona; el asistente solo guarda los mensajes                              |

- Las transiciones válidas están en `ConversationPolicy.ts` (`requireConversationTransition`).
- Un botón viejo de pago que se toque mientras el cliente navega muestra la bolsa otra vez; nunca cobra directo.
- Una conversación inactiva 24 h vuelve a `IDLE` con el carrito vacío.
- Cada decisión queda en `WhatsAppConversationEvent` con el disparador, el mensaje, el pedido y el operador.

Los ids de botones y filas (`m:cat`, `c:<slug>:<página>`, `p:<producto>:<página>`, `v:<variante>`, `q:<n>`, `k:hold`, `pay:online`…) se validan en `parseReplyId`. Un id alterado se trata como mensaje no entendido.

## Modos de un número

| Modo     | Qué hace                                                                                                                                    |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `OFF`    | Ignora los mensajes de ese número. Si es el número de la tienda, la web vuelve a usar `WHATSAPP_PHONE`.                                     |
| `SHADOW` | **Prueba en sombra.** Procesa todo y guarda en Conversaciones lo que respondería (`SKIPPED_SHADOW`), sin enviar. Los apartados sí se crean. |
| `LIVE`   | Responde a los clientes.                                                                                                                    |

## Cambiar de número

1. En Meta, agrega el número nuevo al mismo WhatsApp Business Account y copia su **Phone number ID** (ver [Configuración en Meta](./configuracion-meta.md#agregar-otro-número)).
2. En **Administración → WhatsApp → Números**, usa **Agregar número** y pega el ID.
   - Déjalo en **Prueba (no envía)**.
   - **Probar conexión** consulta a Meta y rellena el número visible y el nombre verificado.
3. Escríbele al número nuevo y revisa en **Conversaciones** lo que habría respondido.
4. Pásalo a **Activo** y usa **Usar en la tienda**. Desde ese momento, los enlaces `wa.me` de los pedidos y del sitio usan el número nuevo; el sitio puede tardar hasta 5 minutos por la caché.
5. Pon el número anterior en **Apagado**.

No se cambia el webhook ni ningún secreto mientras el número sea de la misma app de Meta. Si el número es de otra app:

- Agrega su token como `WHATSAPP_ACCESS_TOKEN_<SUFIJO>` (por ejemplo `WHATSAPP_ACCESS_TOKEN_2`).
- En **Opciones avanzadas** del número, escribe ese nombre.
- La tabla solo guarda el _nombre_ del secreto. La BD y la API rechazan cualquier nombre que no empiece con `WHATSAPP_ACCESS_TOKEN`, así nadie puede hacer que el asistente envíe otro secreto a Meta.

Los textos (nombre de la tienda, saludo, mensaje de traspaso, horario y correo que recibe avisos de chats pendientes) también se editan por número en la misma pantalla.

## Bandeja (Conversaciones)

- **Requieren atención** lista los chats en `HANDOFF` con su motivo («Posible reclamo», «Envió image», «Pago en persona del pedido #41»…).
- **Responder** envía texto y deja el chat con el equipo. WhatsApp solo permite texto libre **dentro de las 24 h** posteriores al último mensaje del cliente. Fuera de esa ventana la bandeja lo indica, porque se necesitan plantillas aprobadas (fase 3).
- **Devolver al asistente** regresa el chat a `IDLE`. Si nadie responde en 24 h, el asistente lo retoma solo.
- Si el número tiene correo de avisos y Resend está configurado, al pasar a `HANDOFF` se envía un correo al equipo.

Permisos:

- `whatsapp:inbox` (ADMIN y OPERATOR): ver y responder chats.
- `whatsapp:config` (solo ADMIN): números y textos.

## Rutas y endpoints

| Ruta / endpoint                                                                        | Acceso                                                         |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `/140210/whatsapp`                                                                     | ADMIN, OPERATOR (`whatsapp:inbox`); pestaña Números solo ADMIN |
| `GET, POST /functions/v1/whatsapp`                                                     | Meta (verify token / firma HMAC)                               |
| `GET /v1/store/contact`                                                                | Público: `{ whatsappPhone }`                                   |
| `GET, POST /v1/admin/whatsapp/channels`, `PUT …/channels/:id`, `POST …/:id/test`       | `whatsapp:config`                                              |
| `GET /v1/admin/whatsapp/conversations[/:id]`, `POST …/:id/(reply\|release\|take-over)` | `whatsapp:inbox`                                               |

`POST /v1/orders` usa el número de la tienda: el canal por defecto que no esté apagado, y si no hay ninguno, `WHATSAPP_PHONE`.

## Mapa de código

```text
supabase/functions/whatsapp/                 # Edge Function del webhook (handler.ts testeable, index.ts)
supabase/functions/_shared/whatsapp/
  bot.ts                                     # composición; publicWhatsAppPhone()
  contracts.ts                               # Zod de números y bandeja; tipos del admin
  domain/   BotMessages · ChannelRules · ChannelSettings · ConversationContext · ConversationPolicy · InboundMessage · OutboundMessage
  application/ BotRouter · BotStore · HandleInboundMessage · ReceiveWebhook · DeliverOutbox · OperatorInbox · ManageChannels · NotifyOrderPayment · outbox
  infra/    MessagingGateway (puerto) · WhatsAppCloudGateway · verifyMetaSignature
src/app/(admin)/admin/(protected)/whatsapp/page.tsx
src/components/admin/WhatsAppWorkspace.tsx
src/modules/whatsapp/                        # dominio del admin y UI (bandeja, números)
```

## Datos

Migración `202612260001_whatsapp_bot`: tablas solo para backend (RLS forzado y permisos solo para `lowkey_api`).

| Tabla                       | Contenido                                                                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WhatsAppChannel`           | Número: `phoneNumberId` único, número visible, versión de Graph API, nombre del secreto del token, modo, `isDefault` (índice único parcial: uno solo), textos |
| `WhatsAppContact`           | `waId` por número, nombre de perfil, `optInAt`, `optedOutAt`, `lastInboundAt` (ventana de 24 h)                                                               |
| `WhatsAppConversation`      | Estado, contexto (bolsa y dato pedido), pedido, motivo del traspaso, `version`                                                                                |
| `WhatsAppMessage`           | Entrantes y salientes con `wamid` único, estado de entrega, intentos, error, operador                                                                         |
| `WhatsAppConversationEvent` | Auditoría de cada decisión y acción del equipo                                                                                                                |

`Order.whatsappConversationId` enlaza el pedido con su chat. El historial del pedido usa el origen nuevo `WHATSAPP_BOT`.

## Configuración

| Variable                         | Dónde                     | Uso                                                        |
| -------------------------------- | ------------------------- | ---------------------------------------------------------- |
| `WHATSAPP_ACCESS_TOKEN`          | `whatsapp`, `api`, `jobs` | Token permanente del System User de Meta                   |
| `WHATSAPP_ACCESS_TOKEN_<SUFIJO>` | igual                     | Solo para números de otra app de Meta                      |
| `WHATSAPP_APP_SECRET`            | `whatsapp`                | Verifica la firma `X-Hub-Signature-256` (sin ella, 503)    |
| `WHATSAPP_VERIFY_TOKEN`          | `whatsapp`                | Respuesta al `hub.challenge` al registrar el webhook       |
| `WHATSAPP_PHONE`                 | `api` (y Next.js)         | Número de respaldo mientras no haya un número de la tienda |
| `SITE_URL`, `STRIPE_SECRET_KEY`  | `whatsapp`, `api`         | Sin ellos el asistente solo ofrece «Pagar en persona»      |
| `RESEND_API_KEY`, `RESEND_FROM`  | `whatsapp`                | Correo opcional al equipo en cada traspaso                 |

`npm run supabase:deploy` sube estos secretos si existen y despliega la función `whatsapp`. Para cambiar uno solo en producción, usa `supabase secrets set NOMBRE=valor` con el valor de producción, nunca el archivo `.env` local.

## Pruebas

- `tests/whatsapp-bot.test.ts` (unitarias, en `npm test`):
  - Firma de Meta y normalización de cada tipo de mensaje.
  - Límites de botones y listas, y validación de ids.
  - Política de estados, palabras clave y ventanas.
  - Gateway: errores reintentables y nombres de secreto prohibidos.
  - Permisos.
  - Router completo con un store falso: compra en línea y en persona, agotado, botón viejo, BAJA/ALTA, traspaso, archivos y expiración.
- `tests/whatsapp-integration.ts` (en `npm run test:integration`, PostgreSQL real):
  - Verificación del webhook y firma alterada.
  - Reentrega sin respuesta doble.
  - Flujo completo hasta el apartado, con precio de servidor, stock reservado y origen `WHATSAPP_BOT`.
  - Silencio en traspaso, respuesta del operador, versión obsoleta, devolución y auditoría.
  - Aviso de pago, BAJA/ALTA, modos `SHADOW` y `OFF`, número desconocido.
  - Cambio de número por defecto reflejado en `wa.me`, `phone_number_id` único y prueba de conexión.

## Fases

| Fase | Alcance                                                                                                                                 | Estado       |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 1    | Webhook, máquina de estados, menús, apartado, link de Stripe, traspaso, bandeja y números                                               | Implementada |
| 2    | Texto libre con Gemini por tool calling restringido (`settings.llmEnabled`). El modelo propone y un botón confirma; nunca crea pedidos. | Pendiente    |
| 3    | Plantillas utility fuera de la ventana de 24 h (pagado, por vencer, cancelado), WhatsApp Flows para datos, catálogo de Meta             | Pendiente    |

Pendientes y límites conocidos:

- **Sin cuenta de Meta todavía.** Ver [Configuración en Meta](./configuracion-meta.md).
- **Fase 2, antes de producción:** la key de Gemini debe ser de un proyecto **con facturación**. En el nivel gratuito Google puede usar las conversaciones de clientes para entrenar sus modelos.
- **Avisos fuera de la ventana de 24 h.** El aviso de pago fuera de la ventana solo se registra (`whatsapp.notice_outside_window`), y una reserva que vence no se avisa por WhatsApp.
- **Datos personales.** El aviso de privacidad (borrador) debe mencionar el tratamiento de número, nombre de perfil y mensajes de WhatsApp.
