# Configuración en Meta (WhatsApp Cloud API)

> Para: quien administra las cuentas de la tienda. Se hace una vez. Agregar o cambiar números después se hace desde el admin ([Cambiar de número](./README.md#cambiar-de-número)).

## 1. App y número de prueba

1. Con la cuenta de Facebook del negocio, entra a [developers.facebook.com](https://developers.facebook.com).
2. **Crear app** → caso de uso **Otro** → tipo **Negocio**. Asóciala al portafolio comercial de la tienda; si no existe, Meta lo crea en el mismo flujo.
3. En la app, agrega el producto **WhatsApp**. Meta crea un **WhatsApp Business Account (WABA)** de prueba y un **número de prueba**.
4. En **WhatsApp → Configuración de la API** copia:
   - **Phone number ID** del número de prueba. Se pega en el admin, no en secretos.
   - **WhatsApp Business Account ID** (opcional, como referencia).
5. En la misma pantalla, agrega hasta 5 teléfonos de prueba como destinatarios y verifícalos con el código que llega por WhatsApp. El número de prueba solo puede escribirles a ellos.

## 2. Token permanente

El token temporal de la pantalla de la API dura 24 h; no lo uses.

1. Entra a **Configuración del negocio → Usuarios → Usuarios del sistema** y agrega un usuario de sistema con rol **Administrador**.
2. **Asignar activos**: la app (control total) y el WABA (control total).
3. **Generar token**:
   - App: la de la tienda.
   - Caducidad: **Nunca**.
   - Permisos: `whatsapp_business_messaging` y `whatsapp_business_management`.
4. Guarda el token como secreto `WHATSAPP_ACCESS_TOKEN`. Nunca lo pegues en el admin ni en el chat.

## 3. Secretos de la función

Cada valor se sube por separado, con el valor de **producción**. No uses `--env-file` con el `.env` local: ya rompió el catálogo una vez.

```bash
npx supabase secrets set --project-ref <ref> WHATSAPP_ACCESS_TOKEN=<token del paso 2>
npx supabase secrets set --project-ref <ref> WHATSAPP_APP_SECRET=<Configuración de la app → Básica → Clave secreta>
npx supabase secrets set --project-ref <ref> WHATSAPP_VERIFY_TOKEN=<texto aleatorio que tú eliges>
npx supabase functions deploy whatsapp --project-ref <ref>
```

`npm run supabase:deploy` también los sube si están en el `.env`, y despliega `api`, `jobs` y `whatsapp`. La migración `202612260001_whatsapp_bot` se aplica con `npm run db:deploy` antes de desplegar las funciones.

## 4. Webhook

1. En la app, entra a **WhatsApp → Configuración → Webhook → Editar**:
   - URL de devolución de llamada: `https://<ref>.supabase.co/functions/v1/whatsapp`
   - Token de verificación: el mismo `WHATSAPP_VERIFY_TOKEN`.
2. Meta llama a la URL con `hub.challenge`. Si la función responde, queda verificada.
3. En **Campos del webhook**, suscríbete a **messages**. Ese campo trae los mensajes y los estados de entrega.

## 5. Registrar el número en el admin

1. En **Administración → WhatsApp → Números**, usa **Agregar número**: Phone number ID, número visible y modo **Prueba (no envía)**.
2. Usa **Probar conexión**: confirma el ID y el token y rellena el nombre verificado.
3. Escribe «hola» desde un teléfono verificado y revisa en **Conversaciones** la respuesta que se habría enviado.
4. Pasa el número a **Activo**, vuelve a escribir y recorre el flujo completo: catálogo, talla, apartar y pagar. Si Stripe está en modo test, paga con la tarjeta `4242 4242 4242 4242`; el chat recibe «¡Recibimos tu pago!».

## Producción

- **Verificación del negocio.** Se hace en el Centro de seguridad del portafolio. Sin ella hay límites bajos de conversaciones.
- **Número real.**
  - Se agrega en **WhatsApp Manager → Números de teléfono**.
  - Ese número **no puede seguir activo en la app de WhatsApp o WhatsApp Business del teléfono**: se migra o se usa uno nuevo.
  - Existe _Coexistence_ (app y Cloud API a la vez), pero requiere el registro por Embedded Signup de un proveedor y no está implementado aquí. Por eso el equipo responde desde la bandeja del admin.
- **Nombre visible.** Meta lo revisa y lo aprueba.
- **Método de pago en el WABA.**
  - Las respuestas dentro de la ventana de 24 h que abrió el cliente no se cobran.
  - Las plantillas (fase 3) sí. Revisa la tarifa vigente de Meta para México.
- **Políticas.** Cumple la Política de WhatsApp Business:
  - Opt-in: el cliente escribe primero.
  - Baja: `BAJA`/`STOP`.
  - Aviso de automatización: el saludo lo incluye.
  - Escape a una persona.

## Agregar otro número

- **Mismo WABA.** En WhatsApp Manager, agrega el número, verifícalo por SMS o llamada y copia su Phone number ID. Después sigue [Cambiar de número](./README.md#cambiar-de-número). El webhook y el token no cambian.
- **Otra app o portafolio.**
  1. Genera su token permanente.
  2. Súbelo como `WHATSAPP_ACCESS_TOKEN_<SUFIJO>`.
  3. Configura el mismo webhook en esa app.
  4. En **Opciones avanzadas** del número, escribe el nombre del secreto.

  `WHATSAPP_APP_SECRET` es uno solo: si la otra app firma con otra clave, sus webhooks se rechazan. Usa una sola app de Meta mientras sea posible.

## Diagnóstico

| Síntoma                                    | Causa probable                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------- |
| Meta no verifica el webhook                | `WHATSAPP_VERIFY_TOKEN` distinto o la función `whatsapp` no está desplegada |
| Logs con `whatsapp.webhook` y `ignored: 1` | El Phone number ID no está en el admin o el número está en **Apagado**      |
| La función responde 401                    | `WHATSAPP_APP_SECRET` no es la clave secreta de la app que envía            |
| Mensajes salientes `FAILED` con `(131047)` | Pasaron más de 24 h desde el último mensaje del cliente                     |
| Mensajes salientes `FAILED` con `(131030)` | Con el número de prueba: el destinatario no está en la lista de verificados |
| «Probar conexión» devuelve 503             | Falta el secreto que indica el número (`WHATSAPP_ACCESS_TOKEN…`)            |
| Respuestas en **No enviado (prueba)**      | El número está en modo Prueba                                               |

Logs útiles en Supabase (Edge Functions → whatsapp):

- `whatsapp.webhook`
- `whatsapp.process_failed`
- `whatsapp.send_failed`
- `whatsapp.background_failed`

En `jobs`, la clave `chat` de `jobs.completed` resume los reintentos.
