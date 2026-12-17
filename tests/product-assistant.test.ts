import { test } from "node:test";
import assert from "node:assert/strict";
import {
  productCreateInput,
  productDraftInput,
} from "../supabase/functions/_shared/contracts.ts";
import {
  productCode,
  suggestSkus,
  suggestSlug,
} from "../supabase/functions/_shared/product-assistant/domain/ProductCodes.ts";
import {
  cleanReading,
  type ProductReading,
} from "../supabase/functions/_shared/product-assistant/domain/ProductReading.ts";
import { readProduct } from "../supabase/functions/_shared/product-assistant/application/readProduct.ts";
import { createGeminiProductModel } from "../supabase/functions/_shared/product-assistant/infra/GeminiProductModel.ts";
import { ProductModelError } from "../supabase/functions/_shared/product-assistant/infra/ProductModel.ts";
import {
  flattenVariants,
  newColor,
  proposalColors,
} from "../src/components/admin/new-variants.ts";

const notes =
  "Hoodie Alo, $1,999, CH a M, negro y azul marino, 2 de cada una, algodón";
const reading: ProductReading = {
  name: "Hoodie Alo",
  description: "Hoodie con capucha.",
  specifications: "Bolsa frontal",
  categories: ["tops"],
  price: { value: 1999, source: "notas" },
  materials: { value: "Algodón", source: "notas" },
  colors: [
    { name: "Negro", hex: "#111111" },
    { name: "Azul marino", hex: "#1B2A4A" },
  ],
  variants: ["Negro", "Azul marino"].flatMap((color) =>
    ["CH", "M"].map((size) => ({ color, size, stock: 2 }))
  ),
  measurements: { source: null, rows: [] },
  modelHeightCm: null,
  modelSize: null,
  photos: [
    { number: 1, color: "azul marino", alt: "Vista frontal" },
    { number: 2, color: null, alt: "" },
  ],
  doubts: [],
};
const context = {
  notes,
  photos: [
    { path: "a.webp", url: "https://fotos.test/a.webp" },
    { path: "b.webp", url: "https://fotos.test/b.webp" },
  ],
  categories: [
    { id: "cat-tops", slug: "tops" },
    { id: "cat-bottoms", slug: "bottoms" },
  ],
};
const has = (warnings: string[], text: string) =>
  warnings.some((w) => w.includes(text));

/** Gemini's answer shape, with a spy on the request. */
function gemini(answer: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const model = createGeminiProductModel(
    { apiKey: "test-key", model: "gemini-test" },
    (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return answer();
    }) as unknown as typeof fetch
  );
  return { model, calls };
}
const completed = (text: string) => () =>
  Response.json({
    status: "completed",
    steps: [
      { type: "thought", content: [{ type: "text", text: "ignorar" }] },
      { type: "model_output", content: [{ type: "text", text }] },
    ],
    usage: {
      total_input_tokens: 100,
      total_output_tokens: 40,
      total_thought_tokens: 10,
    },
  });
const ask = (model: ReturnType<typeof gemini>["model"]) =>
  readProduct(model, {
    notes,
    images: [{ url: "https://fotos.test/a.webp", mimeType: "image/webp" }],
    categories: [{ name: "Tops", slug: "tops" }],
  });
const failsAs = (kind: string) => (e: unknown) =>
  e instanceof ProductModelError && e.kind === kind;

test("a valid answer is read and the request does not store the conversation", async () => {
  const { model, calls } = gemini(completed(JSON.stringify(reading)));
  const result = await ask(model);
  assert.deepEqual(result.reading, reading);
  assert.deepEqual(result.usage, { input: 100, output: 50 });
  const { url, init } = calls[0];
  assert.ok(!url.includes("test-key"), "the key never travels in the URL");
  assert.equal(
    (init.headers as Record<string, string>)["x-goog-api-key"],
    "test-key"
  );
  const body = JSON.parse(String(init.body));
  assert.equal(body.store, false);
  assert.equal(body.model, "gemini-test");
  assert.deepEqual(
    body.input.map((i: { type: string }) => i.type),
    ["text", "text", "image"]
  );
  assert.equal(body.input[2].uri, "https://fotos.test/a.webp");
  assert.match(body.input[0].text, /- tops: Tops/);
});

test("every provider failure has its own kind and is not retried", async () => {
  const error = (status: number, code: string) => () =>
    Response.json({ error: { code, message: "detalle" } }, { status });
  const timeout = () => {
    throw new DOMException("tardó", "TimeoutError");
  };
  const cases: [string, () => Response][] = [
    ["quota", error(429, "quota_exceeded")],
    ["quota", error(429, "rate_limit_exceeded")],
    ["config", error(401, "authentication")],
    ["config", error(404, "not_found")],
    ["blocked", error(400, "safety")],
    ["unavailable", error(500, "internal")],
    ["unavailable", () => new Response("<html>", { status: 503 })],
    ["timeout", timeout],
    [
      "unavailable",
      () => {
        throw new TypeError("sin red");
      },
    ],
    ["invalid", () => Response.json({ status: "incomplete", steps: [] })],
    ["invalid", completed("no es json")],
    ["invalid", completed(JSON.stringify({ name: "Hoodie" }))],
    // A category that is not in the store's list.
    [
      "invalid",
      completed(JSON.stringify({ ...reading, categories: ["zapatos"] })),
    ],
  ];
  for (const [kind, answer] of cases) {
    const { model, calls } = gemini(answer);
    await assert.rejects(ask(model), failsAs(kind), kind);
    assert.equal(calls.length, 1, kind);
  }
});

test("a complete reading fills the form without warnings", () => {
  const draft = cleanReading(reading, context);
  assert.deepEqual(draft.warnings, []);
  assert.equal(draft.salePrice, "1999");
  assert.equal(draft.materials, "Algodón");
  assert.deepEqual(draft.categoryIds, ["cat-tops"]);
  assert.deepEqual(draft.colors[1], {
    name: "Azul marino",
    hex: "#1b2a4a",
    sizes: [
      { size: "CH", stock: 2 },
      { size: "M", stock: 2 },
    ],
  });
  // Photo colors match the variant name, whatever the capitalization.
  assert.equal(draft.images[0].color, "Azul marino");
  assert.equal(draft.images[1].color, null);
  assert.equal(draft.images[1].alt, "Hoodie Alo");
});

test("facts without a source are dropped and reported", () => {
  const draft = cleanReading(
    {
      ...reading,
      price: { value: 1500, source: null },
      materials: { value: "Poliéster", source: null },
      measurements: {
        source: null,
        rows: [{ size: "M", chestCm: 50, waistCm: null, hipCm: null }],
      },
    },
    context
  );
  assert.equal(draft.salePrice, "");
  assert.equal(draft.materials, "");
  assert.deepEqual(draft.measurements, []);
  assert.ok(has(draft.warnings, "precio"));
  assert.ok(has(draft.warnings, "composición"));
});

test("without notes nothing can claim to come from them", () => {
  const draft = cleanReading(
    { ...reading, modelHeightCm: 180, modelSize: "M" },
    { ...context, notes: "" }
  );
  assert.equal(draft.salePrice, "");
  assert.equal(draft.materials, "");
  assert.equal(draft.modelHeightCm, null);
  assert.equal(draft.modelSize, null);
  assert.ok(draft.colors.every((c) => c.sizes.every((s) => s.stock === 0)));
  assert.ok(has(draft.warnings, "agotada"));
});

test("a price that the notes do not contain must be confirmed", () => {
  const draft = cleanReading(
    { ...reading, price: { value: 999, source: "notas" } },
    { ...context, notes: "hoodie en 1500" }
  );
  assert.equal(draft.salePrice, "999");
  assert.ok(has(draft.warnings, "Confirma el precio"));
});

test("a composition that the notes do not contain must be confirmed", () => {
  const warned = (materials: ProductReading["materials"], text: string) =>
    has(
      cleanReading({ ...reading, materials }, { ...context, notes: text })
        .warnings,
      "Confirma la composición"
    );
  assert.ok(warned({ value: "Algodón", source: "notas" }, "hoodie 1999"));
  assert.ok(warned({ value: "Algodón", source: "etiqueta" }, "hoodie 1999"));
  assert.ok(
    !warned({ value: "100% algodón", source: "notas" }, "100% ALGODON")
  );
});

test("repeated, unknown and out-of-range variants are repaired", () => {
  const draft = cleanReading(
    {
      ...reading,
      colors: [
        { name: "Negro", hex: "negro" },
        { name: "NEGRO", hex: "#000000" },
      ],
      variants: [
        { color: "Negro", size: "M", stock: -4 },
        { color: "negro", size: "m", stock: 9 },
        { color: "Rojo", size: "M", stock: 1.4 },
        { color: "Rojo", size: " ", stock: 1 },
      ],
      doubts: ["Faltan las medidas.", "Faltan las medidas."],
    },
    context
  );
  assert.deepEqual(
    draft.colors.map((c) => [c.name, c.hex, c.sizes]),
    [
      ["Negro", "#222222", [{ size: "M", stock: 0 }]],
      ["Rojo", "#222222", [{ size: "M", stock: 1 }]],
    ]
  );
  assert.ok(has(draft.warnings, "tono de «Rojo»"));
  assert.equal(
    draft.warnings.filter((w) => w === "Faltan las medidas.").length,
    1
  );
});

test("slug and SKUs are generated by code and never repeat", () => {
  assert.equal(
    suggestSlug("Suéter Alo Crew Neck", 100),
    "sueter-alo-crew-neck"
  );
  assert.equal(suggestSlug("Suéter Alo", 7), "sueter");
  assert.equal(productCode("Hoodie Alo"), "LKS-HOO-ALO");
  assert.equal(productCode("Hoodie Alo", 2), "LKS-HOO-ALO-2");
  assert.equal(productCode("  "), "LKS-PRENDA");
  const skus = suggestSkus("LKS-HOO-ALO", [
    { color: "Azul marino", size: "M" },
    { color: "Azul marfil", size: "M" },
    { color: "", size: "" },
  ]);
  assert.deepEqual(skus, [
    "LKS-HOO-ALO-AZUMAR-M",
    "LKS-HOO-ALO-AZUMAR-M-2",
    "LKS-HOO-ALO-COL-UNI",
  ]);
});

test("the proposal becomes editable variants that the API accepts", () => {
  const colors = proposalColors({
    colors: cleanReading(reading, context).colors.map((c) => ({
      ...c,
      sizes: c.sizes.map((s) => ({ ...s, sku: "" })),
    })),
  });
  const { variants, labels, error } = flattenVariants("Hoodie Alo", colors);
  assert.equal(error, null);
  assert.equal(variants.length, 4);
  assert.equal(labels[3], "Azul marino / M");
  assert.equal(variants[3].sku, "LKS-HOO-ALO-AZUMAR-M");
  const product = {
    name: "Hoodie Alo",
    slug: "hoodie-alo",
    description: "",
    materials: "",
    specifications: "",
    salePrice: "1999",
    modelHeightCm: null,
    modelSize: null,
    measurements: [],
    categoryIds: [crypto.randomUUID()],
    images: [],
    complementaryIds: [],
  };
  assert.equal(
    productCreateInput.parse({ ...product, variants }).variants.length,
    4
  );
  assert.deepEqual(productCreateInput.parse(product).variants, []);
  const rejected = (changed: object) => {
    const parsed = productCreateInput.safeParse({
      ...product,
      variants: [variants[0], { ...variants[1], ...changed }],
    });
    return parsed.success ? "" : parsed.error.issues[0].message;
  };
  assert.equal(rejected({ sku: variants[0].sku }), "SKU repetido");
  assert.equal(rejected({ size: "ch" }), "Talla y color repetidos");
  assert.match(rejected({ stock: -1 }), /negativo/);
});

test("a new color repeats the previous sizes and empty colors are reported", () => {
  const first = newColor();
  first.sizes[0].size = "CH";
  assert.deepEqual(
    newColor(first).sizes.map((s) => [s.size, s.sku, s.stock]),
    [["CH", "", ""]]
  );
  assert.match(
    flattenVariants("Hoodie", [{ ...first, name: "Negro", sizes: [] }]).error!,
    /Negro: agrega al menos una talla/
  );
});

test("the draft request accepts only uploaded files and short notes", () => {
  const path = "0f9c-1.webp";
  assert.equal(productDraftInput.parse({ imagePaths: [path] }).notes, "");
  for (const input of [
    { imagePaths: [] },
    { imagePaths: ["../secreto.webp"] },
    { imagePaths: ["https://otro.test/a.webp"] },
    { imagePaths: [path, path] },
    { imagePaths: Array.from({ length: 9 }, (_, i) => `a${i}.webp`) },
    { imagePaths: [path], notes: "a".repeat(2001) },
    { imagePaths: [path], publish: true },
  ])
    assert.equal(productDraftInput.safeParse(input).success, false);
});
