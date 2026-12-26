import type { OutboundMessage } from "../domain/OutboundMessage.ts";

/**
 * Provider-neutral port. WhatsApp Cloud API is the only adapter today; a BSP
 * such as 360dialog or Twilio would only need another implementation.
 */
export type PhoneNumberInfo = {
  displayPhone: string;
  verifiedName: string | null;
  qualityRating: string | null;
};

export type MessagingGateway = {
  /** Returns the provider's message id. */
  send(to: string, message: OutboundMessage): Promise<string>;
  markRead(messageId: string): Promise<void>;
  phoneNumberInfo(): Promise<PhoneNumberInfo>;
};

/** What a gateway needs from a channel row. */
export type ChannelConnection = {
  phoneNumberId: string;
  graphApiVersion: string;
  accessTokenSecret: string;
};

export type GatewayFactory = (channel: ChannelConnection) => MessagingGateway;
