import { api } from "@/lib/api";

/**
 * Datos públicos de contacto y entrega de la tienda.
 * Fuente única para el footer y las páginas de Envíos, Preguntas frecuentes y Contacto.
 */

export const INSTAGRAM = {
  handle: "@lowkey_saints",
  url: "https://www.instagram.com/lowkey_saints/",
} as const;

/** Correo simulado hasta contar con el dominio definitivo. */
export const CONTACT_EMAIL = "hola@lowkey-saints.com";

export type PickupPoint = {
  name: string;
  city: string;
  mapsUrl: string;
};

const mapsSearch = (query: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

export const PICKUP_POINTS: PickupPoint[] = [
  {
    name: "Punto Guadiana",
    city: "Durango, Dgo.",
    mapsUrl: mapsSearch("Punto Guadiana Durango"),
  },
  {
    name: "Paseo Durango",
    city: "Durango, Dgo.",
    mapsUrl: mapsSearch("Paseo Durango"),
  },
  {
    name: "Portal Durango",
    city: "Durango, Dgo.",
    mapsUrl: mapsSearch("Portal Durango"),
  },
];

/** Segundos que el servidor reutiliza el número antes de pedirlo otra vez. */
const REVALIDATE_SECONDS = 300;

function formatWhatsApp(digits: string) {
  if (!/^\d{8,15}$/.test(digits)) return null;
  const local = digits.slice(-10);
  const country = digits.slice(0, -10);
  const display = `${country ? `+${country} ` : ""}${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  return { url: `https://wa.me/${digits}`, display };
}

/**
 * Número comercial de WhatsApp. Lo decide la API: el número marcado «de la
 * tienda» en Administración → WhatsApp, o `WHATSAPP_PHONE` mientras no haya
 * ninguno. Si la API no responde se usa `WHATSAPP_PHONE` de Next. Se cachea
 * 5 minutos. Solo debe llamarse desde Server Components.
 */
export async function getWhatsApp() {
  const fallback = process.env.WHATSAPP_PHONE?.replace(/\D/g, "") ?? "";
  try {
    const { whatsappPhone } = await api<{ whatsappPhone: string | null }>(
      "/store/contact",
      { next: { revalidate: REVALIDATE_SECONDS } }
    );
    return formatWhatsApp(whatsappPhone ?? "");
  } catch {
    return formatWhatsApp(fallback);
  }
}
