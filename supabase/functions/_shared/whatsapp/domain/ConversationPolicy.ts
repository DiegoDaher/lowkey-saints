export const conversationStates = [
  "IDLE",
  "BROWSING",
  "VARIANT_SELECT",
  "CART",
  "AWAITING_DETAILS",
  "PAYMENT_PENDING",
  "HANDOFF",
] as const;
export type ConversationState = (typeof conversationStates)[number];

/**
 * Valid moves of the bot. Buttons of earlier messages can be tapped at any
 * time, so browsing states reach each other freely; what the table forbids is
 * skipping the cart (no payment without one) and leaving HANDOFF on the bot's
 * own: only an operator or the inactivity policy returns it.
 */
const browsing: ConversationState[] = [
  "IDLE",
  "BROWSING",
  "VARIANT_SELECT",
  "CART",
  "HANDOFF",
];
const transitions: Record<ConversationState, readonly ConversationState[]> = {
  IDLE: browsing,
  BROWSING: browsing,
  VARIANT_SELECT: browsing,
  CART: [...browsing, "AWAITING_DETAILS", "PAYMENT_PENDING"],
  AWAITING_DETAILS: [...browsing, "AWAITING_DETAILS", "PAYMENT_PENDING"],
  PAYMENT_PENDING: [...browsing, "PAYMENT_PENDING"],
  HANDOFF: ["HANDOFF"],
};

export function canTransition(from: ConversationState, to: ConversationState) {
  return transitions[from].includes(to);
}

export class ConversationTransitionError extends Error {
  constructor(
    readonly from: ConversationState,
    readonly to: ConversationState
  ) {
    super(`Invalid conversation transition ${from} -> ${to}`);
    this.name = "ConversationTransitionError";
  }
}

export function requireConversationTransition(
  from: ConversationState,
  to: ConversationState
) {
  if (!canTransition(from, to)) throw new ConversationTransitionError(from, to);
}

const HOUR = 60 * 60 * 1000;
/** Meta's customer service window: free-form replies only inside it. */
export const SERVICE_WINDOW_MS = 24 * HOUR;
/** An abandoned cart or menu restarts after this long without messages. */
export const CONTEXT_TTL_MS = 24 * HOUR;
/** A handoff nobody answered gives the chat back to the bot. */
export const HANDOFF_TTL_MS = 24 * HOUR;
/** Unrecognized messages in a row before a person takes over. */
export const MAX_MISSES = 2;
export const MAX_INVALID_ANSWERS = 3;

export function isServiceWindowOpen(
  lastInboundAt: Date | null,
  now = new Date()
) {
  return (
    !!lastInboundAt &&
    now.getTime() - lastInboundAt.getTime() < SERVICE_WINDOW_MS
  );
}

export function isContextExpired(lastActivityAt: Date, now = new Date()) {
  return now.getTime() - lastActivityAt.getTime() >= CONTEXT_TTL_MS;
}

export function isHandoffExpired(
  handoffAt: Date | null,
  lastOperatorReplyAt: Date | null,
  now = new Date()
) {
  const since = Math.max(
    handoffAt?.getTime() ?? 0,
    lastOperatorReplyAt?.getTime() ?? 0
  );
  return since > 0 && now.getTime() - since >= HANDOFF_TTL_MS;
}

export type TextIntent =
  "opt-out" | "opt-in" | "menu" | "human" | "complaint" | "unknown";

function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const OPT_OUT = new Set([
  "stop",
  "baja",
  "alto",
  "cancelar suscripcion",
  "no molestar",
]);
const OPT_IN = new Set(["alta", "start", "reanudar"]);
const MENU = new Set([
  "menu",
  "hola",
  "inicio",
  "buenas",
  "buenos dias",
  "buenas tardes",
  "buenas noches",
  "hi",
  "hello",
  "volver",
]);
const HUMAN = /\b(humano|asesor|asesora|persona|agente|operador|alguien)\b/;
const COMPLAINT =
  /\b(reclamo|queja|problema|devolucion|reembolso|fraude|estafa|no llego|no me llego|cobro doble|me cobraron|defectuos[oa]|roto|rota)\b/;

/** Deterministic keyword reading; free text understanding is phase 2. */
export function textIntent(text: string): TextIntent {
  const t = normalize(text);
  if (OPT_OUT.has(t)) return "opt-out";
  if (OPT_IN.has(t)) return "opt-in";
  if (MENU.has(t)) return "menu";
  if (COMPLAINT.test(t)) return "complaint";
  if (HUMAN.test(t)) return "human";
  return "unknown";
}

export function cleanName(text: string): string | null {
  const name = text.replace(/\s+/g, " ").trim();
  return name.length >= 2 &&
    name.length <= 100 &&
    /^[\p{L}][\p{L} .'-]*$/u.test(name)
    ? name
    : null;
}
