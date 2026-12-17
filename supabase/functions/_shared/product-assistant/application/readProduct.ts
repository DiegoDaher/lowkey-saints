import { z } from "zod";
import {
  productInstructions,
  productReadingSchema,
  type ProductReading,
} from "../domain/ProductReading.ts";
import {
  ProductModelError,
  type ModelImage,
  type ProductModel,
} from "../infra/ProductModel.ts";

/** One model call, validated. Also used by scripts/eval-product-assistant.mjs. */
export async function readProduct(
  model: ProductModel,
  input: {
    notes: string;
    images: ModelImage[];
    categories: { name: string; slug: string }[];
  }
): Promise<{
  reading: ProductReading;
  usage: { input: number; output: number };
}> {
  const schema = productReadingSchema(input.categories.map((c) => c.slug));
  const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  delete jsonSchema.$schema;
  const { data, usage } = await model.generate({
    instructions: productInstructions,
    text: [
      "Categorías permitidas (slug: nombre):",
      ...input.categories.map((c) => `- ${c.slug}: ${c.name}`),
      "",
      "Notas del administrador:",
      input.notes || "(sin notas)",
    ].join("\n"),
    images: input.images,
    schema: jsonSchema,
  });
  const parsed = schema.safeParse(data);
  if (!parsed.success)
    throw new ProductModelError(
      "invalid",
      "Campos inesperados: " +
        parsed.error.issues
          .slice(0, 5)
          .map((i) => i.path.join("."))
          .join(", ")
    );
  return { reading: parsed.data, usage };
}
