# Asistente de productos con IA

> Módulo: [Administración](./README.md) · Ruta: `/140210/productos` · Acceso: solo ADMIN (permiso `catalog:write`)

El administrador sube fotos de una prenda y escribe una nota corta. La IA llena el editor de producto y una persona lo revisa, corrige y guarda. **La IA nunca guarda ni publica.**

El botón «Nuevo con IA» aparece solo con `NEXT_PUBLIC_PRODUCT_ASSISTANT=true`.

## Flujo

1. «Nuevo con IA» abre un modal para subir de 1 a 8 fotos y escribir notas (máximo 2000 caracteres). Ejemplo: «hoodie Alo, 1999, CH a G, negro y azul marino, 2 de cada una».
2. «Generar borrador» envía las fotos y las notas. Puede tardar hasta 90 segundos y se puede cancelar.
3. Se abre el [editor de producto](./catalogo-e-inventario.md#editor-de-producto-modal) ya lleno, con la lista de lo que falta o conviene confirmar.
4. Al guardar se crean juntos el producto, las variantes, las existencias y el color de cada foto.

Si la generación falla, las fotos y las notas se conservan para reintentar.

## Qué no se inventa

| Dato                          | De dónde puede salir                 | Si no aparece                                 |
| ----------------------------- | ------------------------------------ | --------------------------------------------- |
| Precio, composición y medidas | Notas o etiqueta legible en una foto | Quedan vacíos; precio y composición se avisan |
| Existencias                   | Solo notas                           | 0, con aviso de que la prenda saldrá agotada  |
| Estatura y talla del modelo   | Solo notas                           | Vacías                                        |
| Costo                         | Nunca se pide ni se sugiere          | Se captura en [Finanzas](./finanzas.md)       |
| Nombre, descripción y colores | Notas y fotos                        | El nombre vacío se avisa                      |
| Dirección del producto y SKU  | Los genera el código, no la IA       | Se evitan los que ya existen                  |

El modelo debe indicar la fuente de cada precio, composición y medida. `cleanReading` elimina los que llegan sin fuente, o con fuente «notas» cuando no se escribieron notas. Esto no detecta una fuente falsa, por eso la revisión humana es obligatoria. Además, se avisa cuando el precio o la composición no aparecen tal cual en las notas.

SKU: `LKS-{prenda}-{color}-{talla}`, por ejemplo `LKS-HOO-ALO-AZUMAR-M`. Es una sugerencia editable.

## Contrato

`POST /v1/admin/products/draft` con `{ imagePaths, notes }`. Responde 200 con un `ProductProposal` (`contracts.ts`). No crea productos.

- `imagePaths`: de 1 a 8 archivos subidos antes con `POST /admin/images`. Deben ser temporales, vigentes y del mismo usuario; si no, 409.
- Límite: 5 borradores por minuto por usuario, aparte del [límite general](../../general/api.md).

| Código | Causa                                                                             |
| ------ | --------------------------------------------------------------------------------- |
| 409    | Una foto venció, ya está vinculada, no existe o es de otra persona                |
| 429    | Se agotó el límite gratuito del proveedor o el de 5 por minuto                    |
| 502    | El proveedor falló, rechazó las fotos o respondió algo que no cumple el esquema   |
| 503    | Faltan `GEMINI_API_KEY` o `AI_PRODUCT_MODEL`, o el proveedor rechaza la solicitud |
| 504    | El modelo tardó más de 90 segundos                                                |

No hay reintentos automáticos. El registro `product.draft` guarda modelo, resultado, número de fotos, duración y tokens; nunca las notas ni las fotos.

## Proveedor y costo

Se usa la API de Gemini (Interactions) con `fetch`, sin SDK. La clave debe ser de un proyecto de Google AI Studio **sin facturación activada**: al agotarse el límite gratuito, la API rechaza la solicitud en lugar de cobrar.

Condiciones del nivel gratuito:

- Google puede usar las fotos y notas para mejorar sus productos, y pueden verlas revisores humanos. El modal lo avisa. No escribir costos, proveedores ni datos de clientes.
- Los límites, precios y modelos gratuitos pueden cambiar. El límite vigente se consulta en AI Studio.

El proveedor recibe la URL pública de cada foto, no el archivo, por el límite de CPU de las Edge Functions.

Para usar otro proveedor, implementar `ProductModel` (`infra/ProductModel.ts`) y cambiar `productModelFromEnv`. El panel y el guardado no cambian.

## Elegir el modelo

```bash
npx tsx scripts/eval-product-assistant.mjs                  # los 4 candidatos
npx tsx scripts/eval-product-assistant.mjs gemini-3.8-flash # solo uno
```

Necesita `GEMINI_API_KEY` en `.env`. Hace una solicitud por modelo y prenda, con las 4 prendas (13 fotos) de `prisma/products/`, y no escribe en la tienda. Compara colores, variantes, categoría, precio, color de cada foto, datos inventados y tiempo; las descripciones se leen a mano.

Elegir el que no invente datos y acierte colores y variantes; si empatan, el más rápido. Son pocas prendas: sirve para descartar modelos, no para medir diferencias finas.

**Estado:** se eligió `gemini-3.5-flash-lite` (comparación del 26 de diciembre de 2026). El formato de la API ya funcionó con llamadas reales.

| Modelo                  | Resultado                                                                      | Segundos  |
| ----------------------- | ------------------------------------------------------------------------------ | --------- |
| `gemini-3.5-flash-lite` | 4/4 correctas en colores, variantes, categoría, precio y fotos; nada inventado | 2.3 – 3.4 |
| `gemini-3.1-flash-lite` | 4/4 correctas, pero inventó «algodón de alta calidad» en una descripción       | 2.4 – 7.8 |
| `gemini-3.8-flash`      | Sin respuestas: 2 tardaron más de 90 segundos y 2 dieron 503                   | —         |
| `gemini-4-hydrogen`     | Sin respuestas: las 4 tardaron más de 90 segundos                              | —         |

Los 503 sugieren que el servicio estaba saturado; `gemini-3.8-flash` y `gemini-4-hydrogen` pueden volver a probarse. El script no revisa el texto: el material inventado de `gemini-3.1-flash-lite` se encontró leyendo las descripciones.

## Código

| Pieza                  | Ubicación                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| Modal del asistente    | `src/components/admin/ProductAssistant.tsx`                                                         |
| Tallas y colores       | `src/components/admin/ProductVariantsSection.tsx`, `new-variants.ts`                                |
| Caso de uso            | `supabase/functions/_shared/product-assistant/application/DraftProductUseCase.ts`, `readProduct.ts` |
| Instrucciones y reglas | `supabase/functions/_shared/product-assistant/domain/ProductReading.ts`                             |
| Dirección y SKU        | `supabase/functions/_shared/product-assistant/domain/ProductCodes.ts`                               |
| Adaptador de Gemini    | `supabase/functions/_shared/product-assistant/infra/GeminiProductModel.ts`                          |

## Despliegue

No lleva migraciones ni dependencias nuevas.

1. Elegir el modelo y guardar `GEMINI_API_KEY` y `AI_PRODUCT_MODEL` en `.env`.
2. Publicar las Edge Functions con `npm run supabase:deploy`, que también sube esos secretos.
3. Publicar Next.js con `NEXT_PUBLIC_PRODUCT_ASSISTANT=false`. La pestaña «Tallas y colores» ya funciona en el alta manual.
4. Crear una prenda de prueba en staging y revisar su ficha y sus existencias.
5. Cambiar la variable a `true` y volver a compilar: las `NEXT_PUBLIC_*` se incrustan en el build.

Para desactivarlo, regresar la variable a `false`. Quitar los secretos también detiene las llamadas al proveedor.

## Pruebas

`tests/product-assistant.test.ts`, `tests/product-assistant.browser.spec.ts` y los escenarios de borrador y alta con variantes de `tests/media-integration.ts`. Todas usan un proveedor simulado.
