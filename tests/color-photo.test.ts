import { test } from "node:test";
import assert from "node:assert/strict";
import { colorPhoto } from "../src/modules/inventory/domain/color-photo";
import { productInput } from "../supabase/functions/_shared/contracts";

const photo = (position: number, color: string | null) => ({
  url: `/p${position}.webp`,
  alt: `Foto ${position}`,
  color,
  position,
});

test("color photo prefers the color, then a general photo, then the cover", () => {
  const images = [photo(2, null), photo(0, "Negro"), photo(1, "Arena")];
  assert.deepEqual(colorPhoto(images, "Arena"), {
    image: images[2],
    exact: true,
  });
  assert.deepEqual(colorPhoto(images, "Azul"), {
    image: images[0],
    exact: false,
  });
  const tagged = [photo(1, "Arena"), photo(0, "Negro")];
  assert.deepEqual(colorPhoto(tagged, "Azul"), {
    image: tagged[1],
    exact: false,
  });
  assert.equal(colorPhoto([], "Negro"), null);
});

test("product photos default to no color and cap its length", () => {
  const base = {
    name: "Prenda",
    slug: "prenda",
    salePrice: "100",
    description: "",
    materials: "",
    specifications: "",
    modelHeightCm: null,
    modelSize: null,
    categoryIds: ["30000000-0000-4000-8000-000000000001"],
    measurements: [],
    complementaryIds: [],
  };
  const path = "0a1b2c3d-0000-4000-8000-000000000001.webp";
  const parsed = productInput.parse({
    ...base,
    images: [{ path, alt: "Frente" }],
  });
  assert.equal(parsed.images[0].color, null);
  assert.equal(
    productInput.parse({
      ...base,
      images: [{ path, alt: "Frente", color: " Negro " }],
    }).images[0].color,
    "Negro"
  );
  assert.equal(
    productInput.safeParse({
      ...base,
      images: [{ path, alt: "Frente", color: "x".repeat(61) }],
    }).success,
    false
  );
});
