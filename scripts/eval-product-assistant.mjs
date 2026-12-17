// Compares free-tier Gemini models with the reference garments.
//   npx tsx scripts/eval-product-assistant.mjs [model ...]
// Needs GEMINI_API_KEY in .env, from a project WITHOUT billing. It sends one
// request per model and garment (16 by default) and writes nothing to the store.
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { readProduct } from "../supabase/functions/_shared/product-assistant/application/readProduct.ts";
import { cleanReading } from "../supabase/functions/_shared/product-assistant/domain/ProductReading.ts";
import { createGeminiProductModel } from "../supabase/functions/_shared/product-assistant/infra/GeminiProductModel.ts";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) throw new Error("Falta GEMINI_API_KEY en .env");
const models = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
    ];
// Same categories that the initial migrations create.
const categories = [
  { name: "Tops", slug: "tops" },
  { name: "Pantalones", slug: "pantalones" },
  { name: "Accesorios", slug: "accesorios" },
  { name: "Drops", slug: "drops" },
  { name: "Calzado", slug: "calzado" },
].map((c) => ({ ...c, id: c.slug }));

const root = new URL("../prisma/products/", import.meta.url);
// The manifest lost its accents when it was saved.
const manifest = JSON.parse(
  (await readFile(new URL("manifest.json", root), "utf8"))
    .replaceAll("Caf?", "Café")
    .replaceAll("Su?ter", "Suéter")
);
const garments = await Promise.all(
  manifest.products.map(async (p) => {
    const unique = (values) => [...new Set(values)];
    const colors = unique(p.variants.map((v) => v.color));
    const sizes = unique(p.variants.map((v) => v.size));
    return {
      ...p,
      colors,
      // Colors go in alphabetical order so the photo order gives nothing away.
      notes: `${p.name}, ${Number(p.salePrice)}, ${sizes[0]} a ${sizes.at(-1)}, ${[
        ...colors,
      ]
        .sort((a, b) => a.localeCompare(b, "es"))
        .join(", ")
        .toLowerCase()}, ${p.variants[0].stock} de cada una`,
      photos: await Promise.all(
        p.images.map(async (im) => ({
          mimeType: "image/webp",
          data: (await readFile(new URL("prepared/" + im.file, root))).toString(
            "base64"
          ),
        }))
      ),
    };
  })
);

const same = (a, b) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();
const combination = (v) => `${v.color}/${v.size}/${v.stock}`.toLowerCase();

function grade(garment, draft) {
  const expected = garment.variants.map(combination).sort();
  const got = draft.colors
    .flatMap((c) => c.sizes.map((s) => combination({ color: c.name, ...s })))
    .sort();
  const invented = [
    draft.materials && "composición",
    draft.measurements.length && "medidas",
    draft.modelHeightCm && "estatura",
    draft.modelSize && "talla del modelo",
  ].filter(Boolean);
  return {
    colores:
      draft.colors.length === garment.colors.length &&
      garment.colors.every((c) => draft.colors.some((d) => same(d.name, c))),
    variantes: expected.join() === got.join(),
    categoria: draft.categoryIds.includes(garment.category),
    precio: Number(draft.salePrice) === Number(garment.salePrice),
    fotos: `${garment.images.filter((im, i) => same(draft.images[i].color, im.color)).length}/${garment.images.length}`,
    inventado: invented.join(", ") || "nada",
  };
}

const rows = [];
for (const id of models) {
  const model = createGeminiProductModel({ apiKey, model: id });
  for (const garment of garments) {
    const start = performance.now();
    const row = { modelo: id, prenda: garment.slug };
    try {
      const { reading, usage } = await readProduct(model, {
        notes: garment.notes,
        images: garment.photos,
        categories,
      });
      const draft = cleanReading(reading, {
        notes: garment.notes,
        photos: garment.images.map((im) => ({ path: im.file, url: "" })),
        categories,
      });
      Object.assign(row, grade(garment, draft), {
        segundos: ((performance.now() - start) / 1000).toFixed(1),
        tokens: `${usage.input}+${usage.output}`,
      });
      console.log(
        `\n[${id}] ${garment.slug}\n  Nombre: ${draft.name}\n  Descripción: ${draft.description}\n  Especificaciones: ${draft.specifications}\n  Avisos: ${draft.warnings.join(" | ")}`
      );
    } catch (e) {
      row.error = `${e.kind ?? e.name}: ${e.message}`;
      console.log(`\n[${id}] ${garment.slug}\n  ${row.error}`);
      // Nothing else will work with this model: do not spend the allowance.
      if (["quota", "config"].includes(e.kind)) {
        rows.push(row);
        break;
      }
    }
    rows.push(row);
  }
}
console.log();
console.table(rows);
