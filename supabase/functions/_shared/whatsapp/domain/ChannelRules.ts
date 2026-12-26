/** Only WHATSAPP_ACCESS_TOKEN or WHATSAPP_ACCESS_TOKEN_<SUFFIX>: a channel row can never make the gateway read another secret. */
export const ACCESS_TOKEN_SECRET = /^WHATSAPP_ACCESS_TOKEN(_[A-Z0-9]{1,32})?$/;
export const GRAPH_API_VERSION = /^v\d{1,2}\.\d$/;
