import { z } from "zod";
import { channelSettings } from "./domain/ChannelSettings.ts";
import {
  ACCESS_TOKEN_SECRET,
  GRAPH_API_VERSION,
} from "./domain/ChannelRules.ts";

const digits = (min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/[+ ()-]/g, ""))
    .refine((v) => new RegExp(`^\\d{${min},${max}}$`).test(v), "Solo números");

const channelFields = {
  label: z.string().trim().min(1).max(60),
  phoneNumberId: digits(5, 30),
  wabaId: digits(5, 30).nullable(),
  displayPhone: digits(8, 15),
  graphApiVersion: z.string().trim().regex(GRAPH_API_VERSION, "Formato vNN.N"),
  accessTokenSecret: z
    .string()
    .trim()
    .regex(
      ACCESS_TOKEN_SECRET,
      "Debe ser WHATSAPP_ACCESS_TOKEN o WHATSAPP_ACCESS_TOKEN_<SUFIJO>"
    ),
  mode: z.enum(["OFF", "SHADOW", "LIVE"]),
  isDefault: z.boolean(),
  settings: channelSettings,
};

export const channelInput = z
  .object({
    ...channelFields,
    wabaId: channelFields.wabaId.optional(),
    graphApiVersion: channelFields.graphApiVersion.default("v23.0"),
    accessTokenSecret: channelFields.accessTokenSecret.default(
      "WHATSAPP_ACCESS_TOKEN"
    ),
    mode: channelFields.mode.default("SHADOW"),
    isDefault: channelFields.isDefault.default(false),
    settings: channelFields.settings.default(channelSettings.parse({})),
  })
  .strict();
export type ChannelInput = z.infer<typeof channelInput>;

/** No defaults here: a field left out of an update keeps its value. */
export const channelUpdateInput = z
  .object({
    label: channelFields.label.optional(),
    phoneNumberId: channelFields.phoneNumberId.optional(),
    wabaId: channelFields.wabaId.optional(),
    displayPhone: channelFields.displayPhone.optional(),
    graphApiVersion: channelFields.graphApiVersion.optional(),
    accessTokenSecret: channelFields.accessTokenSecret.optional(),
    mode: channelFields.mode.optional(),
    isDefault: channelFields.isDefault.optional(),
    settings: channelFields.settings.optional(),
    version: z.number().int().min(0),
  })
  .strict();
export type ChannelUpdateInput = z.infer<typeof channelUpdateInput>;

export const conversationsQuery = z.object({
  filter: z.enum(["handoff", "all"]).default("handoff"),
  page: z.coerce.number().int().min(1).max(500).default(1),
  q: z.string().trim().max(60).optional(),
});

export const operatorReplyInput = z
  .object({
    text: z.string().trim().min(1).max(4096),
    version: z.number().int().min(0),
  })
  .strict();

export const conversationVersionInput = z
  .object({ version: z.number().int().min(0) })
  .strict();

export interface AdminWhatsAppChannel {
  id: string;
  label: string;
  phoneNumberId: string;
  wabaId: string | null;
  displayPhone: string;
  verifiedName: string | null;
  graphApiVersion: string;
  accessTokenSecret: string;
  mode: "OFF" | "SHADOW" | "LIVE";
  isDefault: boolean;
  settings: z.infer<typeof channelSettings>;
  /** Whether the named secret exists in the Edge environment. */
  tokenConfigured: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminConversationSummary {
  id: string;
  waId: string;
  profileName: string | null;
  channelLabel: string;
  state: string;
  handoffReason: string | null;
  handoffAt: string | null;
  lastActivityAt: string;
  windowOpen: boolean;
  optedOut: boolean;
  lastMessage: string | null;
  version: number;
}

export interface AdminConversationMessage {
  id: string;
  direction: "IN" | "OUT";
  kind: string;
  text: string;
  status: string;
  error: string | null;
  sentAt: string;
  fromOperator: boolean;
}

export interface AdminConversationDetail extends AdminConversationSummary {
  orderId: string | null;
  messages: AdminConversationMessage[];
}
