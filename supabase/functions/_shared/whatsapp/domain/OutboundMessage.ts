/**
 * Provider-neutral outbound messages. Builders clip every field to the
 * WhatsApp Cloud API limits so a long product name can never make Meta reject
 * the whole reply.
 */
export const LIMITS = {
  text: 4096,
  body: 1024,
  footer: 60,
  header: 60,
  buttons: 3,
  buttonTitle: 20,
  listButton: 20,
  rows: 10,
  rowTitle: 24,
  rowDescription: 72,
  sectionTitle: 24,
  replyId: 200,
  caption: 1024,
} as const;

export type ReplyButton = { id: string; title: string };
export type ListRow = { id: string; title: string; description?: string };

export type OutboundMessage =
  /** `preview` lets WhatsApp show the page behind the first link. */
  | { kind: "text"; text: string; preview?: boolean }
  | {
      kind: "buttons";
      body: string;
      footer?: string;
      buttons: ReplyButton[];
    }
  | {
      kind: "list";
      body: string;
      button: string;
      sectionTitle: string;
      rows: ListRow[];
      footer?: string;
    }
  | { kind: "cta_url"; body: string; buttonText: string; url: string }
  | { kind: "image"; url: string; caption?: string };

export function clip(value: string, max: number) {
  const text = value.trim();
  return text.length <= max ? text : text.slice(0, max - 1).trimEnd() + "…";
}

export const text = (body: string, preview = false): OutboundMessage => ({
  kind: "text",
  text: clip(body, LIMITS.text),
  ...(preview ? { preview: true } : {}),
});

export function buttons(
  body: string,
  options: ReplyButton[],
  footer?: string
): OutboundMessage {
  if (!options.length || options.length > LIMITS.buttons)
    throw new Error("A reply-button message needs 1 to 3 buttons");
  return {
    kind: "buttons",
    body: clip(body, LIMITS.body),
    ...(footer ? { footer: clip(footer, LIMITS.footer) } : {}),
    buttons: options.map((b) => ({
      id: clip(b.id, LIMITS.replyId),
      title: clip(b.title, LIMITS.buttonTitle),
    })),
  };
}

export function list(
  body: string,
  button: string,
  sectionTitle: string,
  rows: ListRow[],
  footer?: string
): OutboundMessage {
  if (!rows.length || rows.length > LIMITS.rows)
    throw new Error("A list message needs 1 to 10 rows");
  return {
    kind: "list",
    body: clip(body, LIMITS.body),
    button: clip(button, LIMITS.listButton),
    sectionTitle: clip(sectionTitle, LIMITS.sectionTitle),
    ...(footer ? { footer: clip(footer, LIMITS.footer) } : {}),
    rows: rows.map((r) => ({
      id: clip(r.id, LIMITS.replyId),
      title: clip(r.title, LIMITS.rowTitle),
      ...(r.description
        ? { description: clip(r.description, LIMITS.rowDescription) }
        : {}),
    })),
  };
}

export const ctaUrl = (
  body: string,
  buttonText: string,
  url: string
): OutboundMessage => ({
  kind: "cta_url",
  body: clip(body, LIMITS.body),
  buttonText: clip(buttonText, LIMITS.buttonTitle),
  url,
});

export const image = (url: string, caption?: string): OutboundMessage => ({
  kind: "image",
  url,
  ...(caption ? { caption: clip(caption, LIMITS.caption) } : {}),
});

/** Shows a message in the admin inbox and in logs. */
export function previewText(message: OutboundMessage): string {
  switch (message.kind) {
    case "text":
      return message.text;
    case "buttons":
      return (
        message.body +
        "\n" +
        message.buttons.map((b) => `[${b.title}]`).join(" ")
      );
    case "list":
      return (
        message.body + "\n" + message.rows.map((r) => "• " + r.title).join("\n")
      );
    case "cta_url":
      return message.body + `\n[${message.buttonText}] ${message.url}`;
    case "image":
      return "🖼 " + (message.caption ?? "");
  }
}
