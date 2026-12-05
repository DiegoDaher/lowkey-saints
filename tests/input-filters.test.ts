import assert from "node:assert/strict";
import test from "node:test";
import {
  filterDecimal,
  filterInteger,
  filterSku,
  filterSlug,
} from "../src/lib/input-filters";
import {
  fieldLimits,
  productInput,
  variantInput,
} from "../supabase/functions/_shared/contracts";

const money = { intDigits: 8, decimals: 2 };
const cm = { intDigits: 3, decimals: 2 };

test("decimal filter keeps valid partial values", () => {
  for (const value of ["", "0", "12", "12.", "12.5", "12.50", ".5"])
    assert.equal(filterDecimal(value, "x", money), value);
  assert.equal(filterDecimal("12,5", "12", money), "12.5");
});

test("decimal filter rejects letters, signs and extra precision", () => {
  for (const value of ["12a", "1e5", "-1", "+1", "1.2.3", "12.345", "abc"])
    assert.equal(filterDecimal(value, "12", money), "12");
  assert.equal(filterDecimal("1000", "100", cm), "100");
  assert.equal(filterDecimal("100.5", "100", { ...cm, max: 100 }), "100");
  assert.equal(filterDecimal("100", "10", { ...cm, max: 100 }), "100");
});

test("integer filter only accepts digits up to the max", () => {
  assert.equal(filterInteger("25", "2", { max: 100000 }), "25");
  assert.equal(filterInteger("", "2", { max: 100000 }), "");
  for (const value of ["2.5", "-2", "2e3", "dos", "100001"])
    assert.equal(filterInteger(value, "2", { max: 100000 }), "2");
});

test("slug and sku filters normalize while typing", () => {
  assert.equal(filterSlug("Camisa Café  Negra"), "camisa-cafe-negra");
  assert.equal(filterSlug("Ñandú_2026!"), "nandu-2026");
  assert.equal(filterSlug(" -inicio"), "inicio");
  assert.equal(filterSku("lks cam 01"), "LKS-CAM-01");
  assert.equal(filterSku("ñ/é#1"), "NE1");
});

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
  images: [],
  measurements: [],
  complementaryIds: [],
};

test("product schema enforces name, slug and centimeter limits", () => {
  assert.equal(productInput.safeParse(base).success, true);
  const tooLong = productInput.safeParse({
    ...base,
    name: "x".repeat(fieldLimits.name + 1),
  });
  assert.equal(tooLong.success, false);
  assert.equal(tooLong.error?.issues[0].message, "Máximo 80 caracteres");
  assert.equal(
    productInput.safeParse({ ...base, slug: "Con Espacios" }).success,
    false
  );
  for (const modelHeightCm of ["0", "1000", "12.345"])
    assert.equal(
      productInput.safeParse({ ...base, modelHeightCm }).success,
      false
    );
  assert.equal(
    productInput.safeParse({ ...base, modelHeightCm: "175.5" }).success,
    true
  );
  const row = { size: "M", chestCm: "0", waistCm: null, hipCm: null };
  assert.equal(
    productInput.safeParse({ ...base, measurements: [row] }).success,
    false
  );
  assert.equal(
    productInput.parse({ ...base, modelSize: "   " }).modelSize,
    null
  );
});

test("variant schema requires uppercase SKU", () => {
  const variant = {
    productId: "30000000-0000-4000-8000-000000000001",
    size: "M",
    color: "Negro",
    colorHex: "#111111",
  };
  assert.equal(
    variantInput.safeParse({ ...variant, sku: "LKS-CAM-01" }).success,
    true
  );
  for (const sku of ["lks-cam", "LKS CAM", "LKS--CAM", "-LKS"])
    assert.equal(variantInput.safeParse({ ...variant, sku }).success, false);
});
