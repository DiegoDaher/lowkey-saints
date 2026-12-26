/** WhatsApp Cloud API adapter over fetch: no SDK in the Deno bundle, injectable in tests. */
import { ProviderError } from "../../restock/infra/ResendMailer.ts";
import {
  ACCESS_TOKEN_SECRET,
  GRAPH_API_VERSION,
} from "../domain/ChannelRules.ts";
import type { OutboundMessage } from "../domain/OutboundMessage.ts";
import type {
  ChannelConnection,
  GatewayFactory,
  MessagingGateway,
} from "./MessagingGateway.ts";

export { ProviderError, ACCESS_TOKEN_SECRET, GRAPH_API_VERSION };

export class ChannelConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChannelConfigError";
  }
}

/** Retrying cannot fix a 4xx (outside the 24 h window, invalid number, bad payload), except 429. */
export function isRetryable(error: unknown) {
  if (!(error instanceof ProviderError)) return false;
  return error.status === null || error.status === 429 || error.status >= 500;
}

export function toCloudPayload(to: string, message: OutboundMessage) {
  const base = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
  };
  switch (message.kind) {
    case "text":
      return {
        ...base,
        type: "text",
        text: { body: message.text, preview_url: message.preview ?? false },
      };
    case "image":
      return {
        ...base,
        type: "image",
        image: {
          link: message.url,
          ...(message.caption ? { caption: message.caption } : {}),
        },
      };
    case "buttons":
      return {
        ...base,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text: message.body },
          ...(message.footer ? { footer: { text: message.footer } } : {}),
          action: {
            buttons: message.buttons.map((b) => ({
              type: "reply",
              reply: { id: b.id, title: b.title },
            })),
          },
        },
      };
    case "list":
      return {
        ...base,
        type: "interactive",
        interactive: {
          type: "list",
          body: { text: message.body },
          ...(message.footer ? { footer: { text: message.footer } } : {}),
          action: {
            button: message.button,
            sections: [{ title: message.sectionTitle, rows: message.rows }],
          },
        },
      };
    case "cta_url":
      return {
        ...base,
        type: "interactive",
        interactive: {
          type: "cta_url",
          body: { text: message.body },
          action: {
            name: "cta_url",
            parameters: { display_text: message.buttonText, url: message.url },
          },
        },
      };
  }
}

export function createWhatsAppCloudGateway(
  config: {
    phoneNumberId: string;
    graphApiVersion: string;
    accessToken: string;
  },
  send: typeof fetch = fetch
): MessagingGateway {
  if (!GRAPH_API_VERSION.test(config.graphApiVersion))
    throw new ChannelConfigError("Versión de Graph API no válida");
  if (!/^\d{5,30}$/.test(config.phoneNumberId))
    throw new ChannelConfigError("phone_number_id no válido");
  const base = `https://graph.facebook.com/${config.graphApiVersion}/${config.phoneNumberId}`;
  async function call(method: "GET" | "POST", url: string, body?: unknown) {
    let res: Response;
    try {
      res = await send(url, {
        method,
        headers: {
          Authorization: "Bearer " + config.accessToken,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) {
      throw new ProviderError(
        null,
        e instanceof Error ? e.message.slice(0, 200) : "Error de red"
      );
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const code = data?.error?.code;
      // Meta signals rate limits with HTTP 400 and code 4/80007/130429/131056.
      const throttled = [4, 80007, 130429, 131056].includes(Number(code));
      throw new ProviderError(
        throttled ? 429 : res.status,
        "WhatsApp respondió HTTP " +
          res.status +
          (code ? " (" + code + ")" : "")
      );
    }
    return data;
  }
  return {
    async send(to, message) {
      const data = await call(
        "POST",
        base + "/messages",
        toCloudPayload(to, message)
      );
      const id = data?.messages?.[0]?.id;
      if (typeof id !== "string")
        throw new ProviderError(null, "Respuesta de WhatsApp incompleta");
      return id;
    },
    async markRead(messageId) {
      await call("POST", base + "/messages", {
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
      });
    },
    async phoneNumberInfo() {
      const data = await call(
        "GET",
        base + "?fields=display_phone_number,verified_name,quality_rating"
      );
      const display = String(data?.display_phone_number ?? "").replace(
        /\D/g,
        ""
      );
      if (!/^\d{8,15}$/.test(display))
        throw new ProviderError(null, "Respuesta de WhatsApp incompleta");
      return {
        displayPhone: display,
        verifiedName:
          typeof data.verified_name === "string" ? data.verified_name : null,
        qualityRating:
          typeof data.quality_rating === "string" ? data.quality_rating : null,
      };
    },
  };
}

/** Resolves the channel's token from its named Edge secret. */
export function cloudGatewayFactory(
  env: (name: string) => string | undefined = (name) => Deno.env.get(name),
  send: typeof fetch = fetch
): GatewayFactory {
  return (channel: ChannelConnection) => {
    if (!ACCESS_TOKEN_SECRET.test(channel.accessTokenSecret))
      throw new ChannelConfigError("Nombre de secreto no permitido");
    const accessToken = env(channel.accessTokenSecret);
    if (!accessToken)
      throw new ChannelConfigError(
        `Falta el secreto ${channel.accessTokenSecret}`
      );
    return createWhatsAppCloudGateway(
      {
        phoneNumberId: channel.phoneNumberId,
        graphApiVersion: channel.graphApiVersion,
        accessToken,
      },
      send
    );
  };
}
