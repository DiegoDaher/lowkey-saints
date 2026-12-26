import type {
  AdminConversationSummary,
  AdminWhatsAppChannel,
} from "../../../../supabase/functions/_shared/whatsapp/contracts";

export type ConversationFilters = {
  filter: "handoff" | "all";
  q: string;
  page: number;
};
export const emptyConversationFilters: ConversationFilters = {
  filter: "handoff",
  q: "",
  page: 1,
};

export function conversationsQuery(filters: ConversationFilters) {
  const params = new URLSearchParams({
    filter: filters.filter,
    page: String(filters.page),
  });
  if (filters.q.trim()) params.set("q", filters.q.trim());
  return "/admin/whatsapp/conversations?" + params.toString();
}

export type ConversationListing = {
  items: AdminConversationSummary[];
  total: number;
  page: number;
  pages: number;
  handoffs: number;
};
export const emptyConversationListing: ConversationListing = {
  items: [],
  total: 0,
  page: 1,
  pages: 1,
  handoffs: 0,
};

export const stateLabels: Record<string, string> = {
  IDLE: "Con el asistente",
  BROWSING: "Viendo catálogo",
  VARIANT_SELECT: "Eligiendo talla",
  CART: "Con bolsa",
  AWAITING_DETAILS: "Capturando datos",
  PAYMENT_PENDING: "Esperando pago",
  HANDOFF: "Requiere atención",
};

export const modeLabels: Record<AdminWhatsAppChannel["mode"], string> = {
  OFF: "Apagado",
  SHADOW: "Prueba (no envía)",
  LIVE: "Activo",
};

export const modeHelp: Record<AdminWhatsAppChannel["mode"], string> = {
  OFF: "Se ignoran los mensajes de este número.",
  SHADOW:
    "El asistente procesa los mensajes y guarda lo que respondería, pero no envía nada. Úsalo para probar un número nuevo.",
  LIVE: "El asistente responde a los clientes.",
};

export const messageStatusLabels: Record<string, string> = {
  RECEIVED: "Recibido",
  PROCESSED: "Atendido",
  QUEUED: "En cola",
  SENDING: "Enviando",
  SENT: "Enviado",
  DELIVERED: "Entregado",
  READ: "Leído",
  FAILED: "Falló",
  SKIPPED_SHADOW: "No enviado (prueba)",
};

export function formatPhone(digits: string) {
  const local = digits.slice(-10);
  const country = digits.slice(0, -10);
  return `${country ? "+" + country + " " : ""}${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
}

export function formatChatDate(iso: string) {
  return new Date(iso).toLocaleString("es-MX", {
    timeZone: "America/Mexico_City",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
