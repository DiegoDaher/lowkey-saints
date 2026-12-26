import { z } from "zod";

/**
 * Per-number texts and switches, edited from the admin. Every field has a
 * default, so a new number works before anyone customizes it.
 */
export const channelSettings = z
  .object({
    storeName: z.string().trim().min(1).max(40).default("Lowkey Saints"),
    greeting: z
      .string()
      .trim()
      .max(600)
      .default(
        "¡Hola! Soy el asistente automático de la tienda. Puedo mostrarte el catálogo, apartar tus prendas y darte el link de pago."
      ),
    handoffMessage: z
      .string()
      .trim()
      .max(600)
      .default(
        "Listo, una persona del equipo seguirá la conversación por aquí en cuanto esté disponible."
      ),
    businessHours: z
      .string()
      .trim()
      .max(200)
      .default("Lunes a sábado de 10:00 a 19:00"),
    /** Email that receives a notice when a chat is handed off. */
    handoffEmail: z.string().trim().max(254).pipe(z.email()).optional(),
    /** Phase 2: free text goes to the language model. Off until it exists. */
    llmEnabled: z.boolean().default(false),
  })
  .strict();
export type ChannelSettings = z.infer<typeof channelSettings>;

export function readSettings(value: unknown): ChannelSettings {
  const parsed = channelSettings.safeParse(value ?? {});
  return parsed.success ? parsed.data : channelSettings.parse({});
}
