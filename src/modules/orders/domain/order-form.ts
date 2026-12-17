/**
 * Validación del formulario de pedido de `/bolsa` y mensajes de error para el
 * cliente. La API vuelve a validar; esto solo adelanta el aviso y lo explica.
 */

export interface OrderFormErrors {
  name?: string;
  phone?: string;
  email?: string;
}

export type OrderPaymentChoice = "STRIPE" | "WHATSAPP";

/** El pago en línea se muestra solo cuando la tienda lo activó. */
export const onlinePaymentsEnabled =
  process.env.NEXT_PUBLIC_ONLINE_PAYMENTS === "true";

/** Igual que la API: +, espacios, guiones y paréntesis se ignoran. */
export function phoneDigits(value: string): string {
  return value.replace(/[+\s()-]/g, "");
}

export function validateOrderForm(values: {
  name: string;
  phone: string;
  email?: string;
  paymentMethod?: OrderPaymentChoice;
}): OrderFormErrors {
  const errors: OrderFormErrors = {};
  const name = values.name.trim();
  if (name.length < 2) errors.name = "Escribe tu nombre para tu pedido.";
  else if (name.length > 100)
    errors.name = "Usa un nombre de 100 caracteres o menos.";

  const phone = values.phone.trim();
  const digits = phoneDigits(phone);
  if (!phone) errors.phone = "Escribe tu teléfono de WhatsApp.";
  else if (!/^\+?[0-9 ()-]+$/.test(phone) || !/^\d+$/.test(digits))
    errors.phone = "Usa solo números, por ejemplo 618 123 4567.";
  else if (digits.length < 10)
    errors.phone = "Faltan dígitos: escribe tu número a 10 dígitos.";
  else if (digits.length > 15)
    errors.phone = "Sobran dígitos: revisa tu número.";

  if (values.paymentMethod === "STRIPE") {
    const email = (values.email ?? "").trim();
    if (!email) errors.email = "Escribe tu correo para enviarte el pago.";
    else if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      errors.email = "Revisa tu correo, por ejemplo nombre@correo.com.";
  }
  return errors;
}

/** Agrupa como 618 123 4567 mientras se escribe (solo números de 10 dígitos). */
export function formatPhoneInput(value: string): string {
  if (/[^\d\s]/.test(value)) return value;
  const digits = value.replace(/\D/g, "");
  if (digits.length > 10) return value;
  return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)]
    .filter(Boolean)
    .join(" ");
}

/**
 * Traduce los errores de `POST /orders` a algo que el cliente pueda resolver.
 * No muestra SKUs ni detalles técnicos.
 */
export function orderErrorMessage(status: number | undefined, message: string) {
  if (message.startsWith("Existencias insuficientes"))
    return "Una de tus piezas ya no tiene suficientes existencias. Baja la cantidad o quítala y vuelve a intentarlo.";
  if (message === "Producto no disponible")
    return "Una de tus piezas ya no está disponible. Quítala de tu bolsa para continuar.";
  if (message === "El apartado está por vencer; crea un pedido nuevo")
    return "Tu apartado está por vencer. Vuelve a crear el pedido para pagar en línea.";
  if (status === 400)
    return "Revisa tu nombre y teléfono (y tu correo si pagas en línea) e inténtalo de nuevo.";
  if (status === 502)
    return "No pudimos abrir el pago en línea. Tu pedido quedó apartado: inténtalo de nuevo en un momento.";
  if (status === 503 && message.startsWith("El pago en línea"))
    return "El pago en línea no está disponible ahora. Elige acordar el pago por WhatsApp.";
  if (status === 429)
    return "Hiciste muchos intentos seguidos. Espera un minuto y vuelve a intentarlo.";
  if (status === undefined)
    return "No pudimos conectar con la tienda. Revisa tu conexión e inténtalo de nuevo.";
  return "No pudimos crear tu pedido. Inténtalo de nuevo en unos minutos.";
}
