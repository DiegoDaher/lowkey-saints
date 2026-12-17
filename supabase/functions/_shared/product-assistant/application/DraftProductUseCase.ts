import type { PrismaClient } from "../../generated/prisma/client.ts";
import { AppError } from "../../AppError.ts";
import { fieldLimits, type ProductProposal } from "../../contracts.ts";
import {
  productCode,
  suggestSkus,
  suggestSlug,
} from "../domain/ProductCodes.ts";
import { cleanReading } from "../domain/ProductReading.ts";
import {
  ProductModelError,
  type ModelFailure,
  type ProductModel,
} from "../infra/ProductModel.ts";
import { readProduct } from "./readProduct.ts";

const failures: Record<ModelFailure, [status: number, message: string]> = {
  quota: [
    429,
    "Se agotó el límite gratuito de la IA. Intenta más tarde o captura la prenda a mano.",
  ],
  timeout: [504, "La IA tardó demasiado. Intenta de nuevo con menos fotos."],
  blocked: [
    502,
    "La IA no pudo procesar estas fotos. Prueba con otras o captura la prenda a mano.",
  ],
  invalid: [502, "La IA no devolvió un borrador válido. Intenta de nuevo."],
  config: [
    503,
    "El asistente no está bien configurado. Captura la prenda a mano y avisa al equipo técnico.",
  ],
  unavailable: [
    502,
    "La IA no está disponible. Intenta de nuevo en un momento.",
  ],
};
const mimeTypes: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/** Reads the photos and notes into a proposal. It never writes products. */
export class DraftProductUseCase {
  constructor(
    private db: PrismaClient,
    private model: ProductModel,
    private publicUrl: (path: string) => string
  ) {}

  async execute(
    input: { imagePaths: string[]; notes: string },
    actor: string
  ): Promise<ProductProposal> {
    const [available, categories] = await Promise.all([
      this.db.productMediaAsset.count({
        where: {
          path: { in: input.imagePaths },
          state: "TEMPORARY",
          createdBy: actor,
          expiresAt: { gt: new Date() },
        },
      }),
      this.db.category.findMany({ orderBy: { name: "asc" } }),
    ]);
    if (available !== input.imagePaths.length)
      throw new AppError(
        409,
        "Una imagen ya no está disponible; vuelve a subirla"
      );
    const photos = input.imagePaths.map((path) => ({
      path,
      url: this.publicUrl(path),
    }));
    const { colors, ...proposal } = cleanReading(
      await this.read(input.notes, photos, categories),
      { notes: input.notes, photos, categories }
    );
    const rows = colors.flatMap((c) =>
      c.sizes.map((s) => ({ color: c.name, size: s.size }))
    );
    const [slug, skus] = await Promise.all([
      this.freeSlug(proposal.name),
      this.freeSkus(proposal.name, rows),
    ]);
    let next = 0;
    return {
      ...proposal,
      slug,
      colors: colors.map((c) => ({
        ...c,
        sizes: c.sizes.map((s) => ({ ...s, sku: skus[next++] })),
      })),
    };
  }

  private async read(
    notes: string,
    photos: { path: string; url: string }[],
    categories: { name: string; slug: string }[]
  ) {
    const start = performance.now();
    // Notes and photos stay out of the logs.
    const log = (result: string, detail: object = {}) =>
      console.log(
        JSON.stringify({
          event: "product.draft",
          model: this.model.id,
          result,
          photos: photos.length,
          durationMs: Math.round(performance.now() - start),
          ...detail,
        })
      );
    try {
      const { reading, usage } = await readProduct(this.model, {
        notes,
        categories,
        images: photos.map(({ path, url }) => ({
          url,
          mimeType: mimeTypes[path.split(".").pop()!],
        })),
      });
      log("ok", usage);
      return reading;
    } catch (e) {
      if (!(e instanceof ProductModelError)) throw e;
      log(e.kind, { error: e.message });
      throw new AppError(...failures[e.kind]);
    }
  }

  private async freeSlug(name: string) {
    // Leaves room for the "-2" suffix of a repeated name.
    const base = suggestSlug(name, fieldLimits.slug - 5);
    if (!base) return "";
    const taken = new Set(
      (
        await this.db.product.findMany({
          where: { slug: { startsWith: base } },
          select: { slug: true },
        })
      ).map((p) => p.slug)
    );
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
    return slug;
  }

  private async freeSkus(
    name: string,
    rows: { color: string; size: string }[]
  ) {
    if (!rows.length) return [];
    const taken = new Set(
      (
        await this.db.productVariant.findMany({
          where: { sku: { startsWith: productCode(name) } },
          select: { sku: true },
        })
      ).map((v) => v.sku)
    );
    for (let attempt = 1; ; attempt++) {
      const skus = suggestSkus(productCode(name, attempt), rows);
      if (!skus.some((sku) => taken.has(sku))) return skus;
    }
  }
}
