# Interfaz del panel

> Módulo: [Administración](./README.md) · Transversal a todas las pantallas del backoffice

Estructura visual, navegación y componentes compartidos del panel. No cambia contratos de API ni requiere migraciones o variables de entorno.

## Layouts

- El layout raíz (`src/app/layout.tsx`) solo aporta fuentes y estilos globales.
- `(store)` monta los proveedores de carrito y catálogo de la tienda; `(admin)` monta únicamente el entorno administrativo (`src/app/(admin)/layout.tsx`, `admin.css`).
- `admin/(access)/layout.tsx` (login, recuperar, restablecer) reutiliza `StoreShell`: cabecera, navegación, pie y proveedores comerciales. `.admin-access-content` también define los tokens `--admin-*`, para que `AuthForm` (tarjeta `.admin-auth`) use los mismos botones que el panel; «Olvidé mi contraseña» va bajo el campo de contraseña para que quede visible en móvil.
- En pantallas de hasta 640 px, Inicio oculta el bloque de bienvenida (`.admin-welcome`) y muestra directo las tarjetas de sección.
- `admin/(protected)/layout.tsx` valida la sesión con `requireAdmin()`, pasa el rol a `AdminNavigation` y muestra el enlace «Saltar al contenido» y el botón «Cerrar sesión».

## Navegación por rol

`src/components/admin/admin-sections.ts` define las secciones y si OPERATOR las ve. `adminHref()` construye las URLs con el prefijo `/140210`.

| Sección    | Ruta                 | ADMIN | OPERATOR | Documentación                                                      |
| ---------- | -------------------- | :---: | :------: | ------------------------------------------------------------------ |
| Inicio     | `/140210`            |   ✓   |    ✓     | Esta página                                                        |
| Productos  | `/140210/productos`  |   ✓   |          | [Catálogo e inventario](./catalogo-e-inventario.md)                |
| Inventario | `/140210/inventario` |   ✓   |    ✓     | [Catálogo e inventario](./catalogo-e-inventario.md)                |
| Órdenes    | `/140210/ordenes`    |   ✓   |    ✓     | [Estados e historial](../pedidos/estados-e-historial.md)           |
| Reposición | `/140210/restock`    |   ✓   |          | [Restock y notificaciones](../pedidos/restock-y-notificaciones.md) |
| Finanzas   | `/140210/finanzas`   |   ✓   |          | [Finanzas y márgenes](./finanzas.md)                               |
| Usuarios   | `/140210/usuarios`   |   ✓   |          | [Usuarios y Mi perfil](./usuarios-y-perfil.md)                     |
| Mi perfil  | `/140210/perfil`     |   ✓   |    ✓     | [Usuarios y Mi perfil](./usuarios-y-perfil.md)                     |

Ocultar una sección es solo presentación: cada página vuelve a exigir su permiso con `requireAdmin("<permiso>")` y la API lo valida de nuevo (ver [Autenticación y acceso](./autenticacion-y-acceso.md)).

- El inicio muestra accesos operativos sin consultar listados.
- Los enlaces del panel no precargan rutas automáticamente: el layout protegido llama a `/admin/me`, así que cada precarga costaría una llamada a la API y competiría con la carga real. Cada enlace muestra su propio spinner mientras navega.

## Componentes compartidos

| Componente                      | Archivo                            | Uso                                                                                                                       |
| ------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `AdminButton`, `AdminLink`      | `AdminButton.tsx`, `AdminLink.tsx` | Botones y enlaces con indicador de carga accesible. `AdminButton` acepta `icon`, `iconOnly` y `size="sm"` (ver abajo)     |
| `AdminBadge`                    | `AdminBadge.tsx`                   | Pastilla de estado con tono `neutral`, `success`, `warning`, `danger` o `info` e ícono opcional                           |
| `AdminPagination`               | `AdminPagination.tsx`              | Paginación compartida (`<nav>` + Anterior/Siguiente con chevrones). Cada vista pasa su propio texto de posición           |
| `AdminEmptyState`               | `AdminEmptyState.tsx`              | Estado vacío con ícono, título, texto y acción opcional                                                                   |
| `ConfirmProvider`, `useConfirm` | `ConfirmDialog.tsx`                | Reemplazo de `window.confirm` basado en promesas, montado dentro de `.admin-area` en `admin/(protected)/layout.tsx`       |
| `AdminHeading`, `AdminLoading`  | `AdminFeedback.tsx`                | Encabezados de pantalla y estados de carga                                                                                |
| `AdminConsole`                  | `AdminConsole.tsx`                 | Pantalla de Inicio: tarjetas de acceso a las secciones permitidas para el rol                                             |
| `AdminModal`                    | `AdminModal.tsx`                   | Diálogo nativo: fondo inerte, scroll bloqueado, retorno de foco, Escape y confirmación de descarte dentro del mismo modal |
| `AdminNavigation`               | `AdminNavigation.tsx`              | Menú lateral filtrado por rol; en móvil, cajón que abre a la derecha (mismo lado que el botón «Menú»)                     |

Todos viven en `src/components/admin/`.

Miniaturas y colores: las fotos del panel usan `next/image` con `unoptimized` y un marcador `--admin-surface-muted` con `ImageOff` ("Sin foto") cuando faltan. La muestra de color es un círculo con el hexadecimal de la variante, `aria-hidden` y siempre acompañado del nombre del color. El inventario agrupa por color en bloques `.admin-inventory-color` con foto 4:5, muestra, nombre y tallas.

La carga diferida de los editores tiene un fallback local para no suspender ni recargar el catálogo completo.

## Campos de formulario

Los formularios de alta y edición impiden escribir valores inválidos; la validación al guardar (Zod) sigue siendo la red final y usa los mismos límites.

- **Límites:** `fieldLimits` en `supabase/functions/_shared/contracts.ts` es la fuente única. El JSX nunca escribe números a mano; cliente, Server Actions y Edge Functions comparten esas cifras.
- **Números:** usar `NumericInput` (`src/components/admin/fields/NumericInput.tsx`), nunca `type="number"`, que deja escribir `e`, `+`, `-` y varios puntos. Es `type="text"` con `inputMode` decimal o numérico (teclado numérico en móvil), acepta parciales como `12.` y bloquea la tecla si el resultado excede los enteros, los decimales o el `max`. La coma se convierte en punto.
- **Texto:** `maxLength` desde `fieldLimits` y `CharCounter` (`fields/CharCounter.tsx`), que aparece al llegar al 80 % («72/80 caracteres») y se pone en rojo al tope. Va dentro del `<label>` con `aria-hidden` para no ensuciar el nombre accesible y se enlaza con `aria-describedby`.
- **Formatos:** `filterSlug` (minúsculas, sin acentos, espacios → guiones) y `filterSku` (mayúsculas, números y guiones) en `src/lib/input-filters.ts`. Filtran en `onChange`, así que cubren teclado y pegado.
- Mensajes de validación en español. En las medidas el error indica la fila y la columna («Talla 1 · cintura: Debe ser mayor que 0»).
- En pruebas, ubicar campos con contador por rol (`getByRole("textbox", { name })`): `getByLabel` también cuenta el texto oculto del label.

## Íconos y acciones

Los íconos son de `lucide-react`, siempre con `aria-hidden` y `strokeWidth` 1.75. Medidas: 16 px dentro de botones con texto, 18 px en botones solo ícono y 20–22 px para cerrar o navegar.

| Acción                     | Ícono                        | Acción              | Ícono                        |
| -------------------------- | ---------------------------- | ------------------- | ---------------------------- |
| Editar                     | `Pencil`                     | Nuevo / Agregar     | `Plus`                       |
| Variantes                  | `Layers`                     | Quitar / Eliminar   | `Trash2`                     |
| Archivar / Restaurar       | `Archive` / `ArchiveRestore` | Mover foto          | `ArrowLeft`                  |
| Guardar / Guardar y cerrar | `Save` / `SaveAll`           | Paginación          | `ChevronLeft`/`ChevronRight` |
| Descartar / Cancelar       | `Undo2` / `X`                | Confirmar pago      | `BadgeCheck`                 |
| Reintentar / Recargar      | `RotateCw`                   | Marcar enviado      | `Truck`                      |
| Buscar / Aplicar filtros   | `Search`                     | Cancelar pedido     | `Ban`                        |
| Enlace de contraseña       | `KeyRound`                   | Historial           | `History`                    |
| Alerta / error de pestaña  | `TriangleAlert`              | Invitar usuario     | `UserPlus`                   |
| Reenviar invitación        | `MailPlus`                   | Desactivar cuenta   | `UserX`                      |
| Reactivar cuenta           | `UserCheck`                  | Cancelar invitación | `Trash2`                     |

Jerarquía:

- **Acciones de fila** en tablas y listas (Editar, Variantes, Archivar, Guardar fila, Reintentar aviso, mover o quitar foto, quitar talla): botón **solo ícono** de 40×40 (34×34 con `size="sm"`). Van agrupadas en `.admin-actions` con `role="group"`.
- El `aria-label` es obligatorio (el tipo de `AdminButton` lo exige con `iconOnly`). Conserva el nombre completo, por ejemplo «Editar Prenda 1» o «Archivar SKU-1». El mismo texto se muestra como tooltip CSS (`data-tooltip`) al pasar el cursor o enfocar con teclado.
- **Transiciones de estado irreversibles** (pedidos) y acciones principales de pantalla mantienen ícono + texto.
- El estado ocupado reemplaza el ícono por el `Spinner`.

## Confirmaciones

`useConfirm()` devuelve `confirm({ title, description?, confirmLabel?, cancelLabel?, tone? })`, que resuelve una `Promise<boolean>`.

- El diálogo es un `<dialog role="alertdialog">` abierto con `showModal()`, así que el navegador atrapa el foco y deja el fondo inerte. Escape cuenta como cancelar.
- Con `tone: "danger"`, el foco empieza en Cancelar para que Enter nunca destruya nada por accidente.
- Varias peticiones seguidas se encolan.
- Fuera del proveedor, por ejemplo en renders aislados, recurre a `window.confirm`.
- El proveedor debe vivir dentro de `.admin-area`, donde se definen los tokens `--admin-*`; fuera de ella el botón primario («Confirmar pago», «Reactivar») queda sin fondo y con texto blanco, invisible.

Se confirma antes de:

- Archivar o restaurar un producto.
- Archivar una variante.
- Quitar una foto.
- Descartar las celdas de inventario o recargar con cambios pendientes.
- Cambiar el estado de un pedido.
- Reintentar avisos de reposición.
- Enviar el enlace de contraseña.
- Salir de Finanzas con cambios sin guardar.

En Finanzas la navegación se detiene primero y se reanuda (`location.assign` o `requestSubmit`) solo si la persona acepta descartar.

## Comportamiento de datos

- **Carga inicial en el servidor.** Productos, Inventario, Órdenes, Finanzas, Reposición y Usuarios piden su primera página (y las categorías, donde hay filtro por categoría) desde `page.tsx` con `loadInitial` (`src/server/admin/initial.ts`), en paralelo con `requireAdmin`. Mientras tanto se ve solo la pantalla con el logo de `loading.tsx` (`BrandLoader`). Después la barra de búsqueda y las tarjetas o la tabla aparecen juntas.
- Cada workspace recibe esos datos como `initial*` (tipo `Initial<T>` y filtros por defecto en `initial-data.ts`) y omite su primer fetch. Si la carga inicial falla con un error que no es de acceso, el workspace vuelve a pedir los datos desde el navegador al montarse.
- Los cambios de filtro, página o reintento se piden desde el cliente. La barra sigue visible y solo la lista muestra el `Spinner` de actualización.
- Las categorías tienen reintento independiente (`useCategories.ts`).
- Las actualizaciones conservan el contenido visible mientras cargan.
- Órdenes evita consultas de fondo simultáneas, agrupa los eventos de foco y visibilidad cercanos, y refresca cada 30 segundos solo con la pestaña visible.

## Accesibilidad y carga

- El foco de los campos se dibuja sobre su propio borde. Botones, enlaces, casillas y otros controles conservan un indicador de teclado visible.
- El estado nunca depende solo del color: las insignias siempre llevan texto y, en alertas, un ícono.
- Los estados vacíos usan `AdminEmptyState` en lugar de un párrafo suelto. Los `role="alert"` y `role="status"` solo se renderizan cuando tienen contenido.
- Las cargas de ruta usan `BrandLoader` (`src/components/ui/BrandLoader.tsx`): el logo de Lowkey Saints con entrada suave, brillo dorado y una barra indeterminada. Al entrar al admin (`admin/loading.tsx`, mientras corre `requireAdmin`) cubre toda la pantalla; al cambiar de sección (`(protected)/loading.tsx`) se muestra en versión compacta dentro del contenido y la barra lateral sigue visible. Aparece tras 150 ms para no parpadear en navegaciones rápidas.
- `Loader` (`src/components/ui/Loader.tsx`, las estrellas) queda para cargas dentro de una sección y `Spinner` (`src/components/ui/Spinner.tsx`) para botones y actualizaciones pequeñas. Los tres, igual que las animaciones, respetan el movimiento reducido (el logo queda fijo, sin brillo).

## Pruebas

- `tests/admin-dashboard.browser.spec.ts`: escritorio y móvil, ausencia de consultas operativas en Inicio, carga y actualización de inventario, foco de campos y reintento de reposición.
- `tests/admin-modals.browser.spec.ts`, `tests/loader.browser.spec.ts`.
- Las confirmaciones se prueban sobre el diálogo propio: `page.getByRole("alertdialog").getByRole("button", { name: "…" })`, no con `page.on("dialog")`.
- Las pruebas navegan con el prefijo público `/140210` y comprueban que `/admin` devuelve 404.
