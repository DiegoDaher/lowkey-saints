/**
 * Normalizes WhatsApp Cloud API webhook payloads. Anything unexpected is
 * skipped instead of throwing: one odd entry must not make Meta redeliver the
 * whole batch forever.
 */
export type InboundContent =
  /** Reply button or list row: the id the bot put there. */
  | { type: "reply"; id: string; title: string }
  | { type: "text"; text: string }
  /** Image, audio, video, document: never trusted as a payment proof. */
  | { type: "media"; mediaType: string; caption?: string }
  | { type: "unsupported"; mediaType: string };

export type InboundMessage = {
  phoneNumberId: string;
  wamid: string;
  waId: string;
  profileName: string | null;
  timestamp: Date;
  content: InboundContent;
};

export type DeliveryStatus = {
  phoneNumberId: string;
  wamid: string;
  status: "sent" | "delivered" | "read" | "failed";
  timestamp: Date;
  error: string | null;
};

export type WebhookBatch = {
  messages: InboundMessage[];
  statuses: DeliveryStatus[];
};

const MEDIA = new Set(["image", "audio", "video", "document", "voice"]);
const STATUSES = new Set(["sent", "delivered", "read", "failed"]);

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null =>
  typeof v === "string" && v.length > 0 ? v : null;

function timestampOf(value: unknown): Date {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0
    ? new Date(seconds * 1000)
    : new Date();
}

function contentOf(message: Json): InboundContent {
  const type = str(message.type) ?? "unknown";
  if (type === "text") {
    const body = str(obj(message.text)?.body);
    return body
      ? { type: "text", text: body.slice(0, 4096) }
      : { type: "unsupported", mediaType: type };
  }
  if (type === "interactive") {
    const interactive = obj(message.interactive);
    const reply =
      obj(interactive?.button_reply) ?? obj(interactive?.list_reply);
    const id = str(reply?.id);
    if (id)
      return {
        type: "reply",
        id: id.slice(0, 256),
        title: (str(reply?.title) ?? "").slice(0, 100),
      };
    return { type: "unsupported", mediaType: "interactive" };
  }
  // Quick-reply button of a template message.
  if (type === "button") {
    const button = obj(message.button);
    const id = str(button?.payload) ?? str(button?.text);
    return id
      ? {
          type: "reply",
          id: id.slice(0, 256),
          title: (str(button?.text) ?? "").slice(0, 100),
        }
      : { type: "unsupported", mediaType: type };
  }
  if (MEDIA.has(type)) {
    const caption = str(obj(message[type])?.caption);
    return {
      type: "media",
      mediaType: type,
      ...(caption ? { caption: caption.slice(0, 1024) } : {}),
    };
  }
  return { type: "unsupported", mediaType: type };
}

export function parseWebhook(payload: unknown): WebhookBatch {
  const batch: WebhookBatch = { messages: [], statuses: [] };
  const root = obj(payload);
  if (root?.object !== "whatsapp_business_account") return batch;
  for (const entry of arr(root.entry)) {
    for (const change of arr(obj(entry)?.changes)) {
      const c = obj(change);
      if (c?.field !== "messages") continue;
      const value = obj(c.value);
      const phoneNumberId = str(obj(value?.metadata)?.phone_number_id);
      if (!value || !phoneNumberId) continue;
      const names = new Map<string, string>();
      for (const contact of arr(value.contacts)) {
        const waId = str(obj(contact)?.wa_id);
        const name = str(obj(obj(contact)?.profile)?.name);
        if (waId && name) names.set(waId, name.slice(0, 100));
      }
      for (const m of arr(value.messages)) {
        const message = obj(m);
        const wamid = str(message?.id);
        const waId = str(message?.from);
        if (!message || !wamid || !waId || !/^\d{6,20}$/.test(waId)) continue;
        batch.messages.push({
          phoneNumberId,
          wamid,
          waId,
          profileName: names.get(waId) ?? null,
          timestamp: timestampOf(message.timestamp),
          content: contentOf(message),
        });
      }
      for (const s of arr(value.statuses)) {
        const status = obj(s);
        const wamid = str(status?.id);
        const kind = str(status?.status);
        if (!status || !wamid || !kind || !STATUSES.has(kind)) continue;
        const error = obj(arr(status.errors)[0]);
        batch.statuses.push({
          phoneNumberId,
          wamid,
          status: kind as DeliveryStatus["status"],
          timestamp: timestampOf(status.timestamp),
          error: error
            ? `${error.code ?? ""} ${str(error.title) ?? ""}`
                .trim()
                .slice(0, 300)
            : null,
        });
      }
    }
  }
  // Meta may deliver out of order; the bot answers in the customer's order.
  batch.messages.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  return batch;
}
