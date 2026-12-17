/** Gemini Interactions API over fetch: no SDK in the Deno bundle, injectable in tests. */
import {
  ProductModelError,
  type ModelFailure,
  type ProductModel,
} from "./ProductModel.ts";

const endpoint =
  "https://generativelanguage.googleapis.com/v1beta/interactions";
/** Supabase answers 504 at 150 s; stop well before to return our own message. */
const TIMEOUT = 90_000;
const blockedCodes = [
  "safety",
  "recitation",
  "prohibited_content",
  "content_blocked",
];

function failureKind(status: number, code: string): ModelFailure {
  if (blockedCodes.includes(code)) return "blocked";
  if (status === 429) return "quota";
  if ([400, 401, 402, 403, 404].includes(status)) return "config";
  return "unavailable";
}

type Interaction = {
  status?: string;
  error?: { code?: string };
  steps?: {
    type?: string;
    content?: { type?: string; text?: string }[];
  }[];
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    total_thought_tokens?: number;
  };
};

export function createGeminiProductModel(
  config: { apiKey: string; model: string },
  send: typeof fetch = fetch
): ProductModel {
  return {
    id: config.model,
    async generate(request) {
      let res: Response;
      let body: Interaction | null;
      try {
        res = await send(endpoint, {
          method: "POST",
          headers: {
            "x-goog-api-key": config.apiKey,
            "Content-Type": "application/json",
            "Api-Revision": "2026-05-20",
          },
          body: JSON.stringify({
            model: config.model,
            // Each draft is independent: there is no conversation to resume.
            store: false,
            system_instruction: request.instructions,
            input: [
              { type: "text", text: request.text },
              ...request.images.flatMap((image, i) => [
                { type: "text", text: `Fotografía ${i + 1}:` },
                {
                  type: "image",
                  mime_type: image.mimeType,
                  ...("url" in image
                    ? { uri: image.url }
                    : { data: image.data }),
                },
              ]),
            ],
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: request.schema,
            },
            generation_config: {
              thinking_level: "low",
              max_output_tokens: 16384,
            },
          }),
          signal: AbortSignal.timeout(TIMEOUT),
        });
        const raw = await res.text();
        try {
          body = JSON.parse(raw);
        } catch {
          body = null;
        }
      } catch (e) {
        const name = e instanceof Error ? e.name : "";
        throw new ProductModelError(
          ["TimeoutError", "AbortError"].includes(name)
            ? "timeout"
            : "unavailable",
          name || "Error de red"
        );
      }
      const code = body?.error?.code ?? "";
      if (!res.ok)
        throw new ProductModelError(
          failureKind(res.status, code),
          `Gemini respondió HTTP ${res.status}${code ? ` (${code})` : ""}`
        );
      if (blockedCodes.includes(code))
        throw new ProductModelError("blocked", code);
      const text = (body?.steps ?? [])
        .filter((step) => step.type === "model_output")
        .flatMap((step) => step.content ?? [])
        .filter((block) => block.type === "text")
        .map((block) => block.text ?? "")
        .join("");
      if (body?.status !== "completed" || !text)
        throw new ProductModelError(
          "invalid",
          `Respuesta incompleta (${body?.status ?? "sin estado"})`
        );
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        throw new ProductModelError("invalid", "La respuesta no es JSON");
      }
      return {
        data,
        usage: {
          input: body.usage?.total_input_tokens ?? 0,
          output:
            (body.usage?.total_output_tokens ?? 0) +
            (body.usage?.total_thought_tokens ?? 0),
        },
      };
    },
  };
}

export function productModelFromEnv(send: typeof fetch = fetch) {
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  const model = Deno.env.get("AI_PRODUCT_MODEL");
  return apiKey && model
    ? createGeminiProductModel({ apiKey, model }, send)
    : null;
}
