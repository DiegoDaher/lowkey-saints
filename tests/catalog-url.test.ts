import { test } from "node:test";
import assert from "node:assert/strict";
import {
  catalogApiQuery,
  catalogHref,
  countActiveFilters,
  defaultCatalogState,
  parseCatalogParams,
  sortSizes,
} from "../src/lib/catalog-url";

test("catalog state round-trips through the URL", () => {
  const href = catalogHref({
    category: "tops",
    q: " hoodie ",
    minPrice: "500",
    maxPrice: "2500",
    sizes: ["M", "L"],
    colors: ["Café"],
    sort: "precio-asc",
    page: 2,
  });
  assert.equal(
    href,
    "/catalogo?categoria=tops&q=hoodie&min=500&max=2500&talla=M&talla=L&color=Caf%C3%A9&orden=precio-asc&pagina=2"
  );
  const parsed = parseCatalogParams(new URL(href, "http://x").searchParams);
  assert.deepEqual(parsed, {
    category: "tops",
    q: "hoodie",
    minPrice: "500",
    maxPrice: "2500",
    sizes: ["M", "L"],
    colors: ["Café"],
    sort: "precio-asc",
    page: 2,
  });
});

test("defaults are omitted and bad values fall back safely", () => {
  assert.equal(catalogHref(), "/catalogo");
  assert.equal(catalogHref({ sort: "recientes", page: 1 }), "/catalogo");
  const parsed = parseCatalogParams(
    new URLSearchParams(
      "orden=random&pagina=-3&min=abc&max=10&talla=M&talla=M&talla=%20"
    )
  );
  assert.equal(parsed.sort, "recientes");
  assert.equal(parsed.page, 1);
  assert.equal(parsed.minPrice, "");
  assert.equal(parsed.maxPrice, "10");
  assert.deepEqual(parsed.sizes, ["M"]);
});

test("an inverted price range is swapped instead of failing the API", () => {
  const parsed = parseCatalogParams(new URLSearchParams("min=900&max=100"));
  assert.equal(parsed.minPrice, "100");
  assert.equal(parsed.maxPrice, "900");
});

test("API query uses the API's parameter names", () => {
  const query = catalogApiQuery({
    ...defaultCatalogState,
    category: "tops",
    q: "alo",
    sizes: ["S"],
  });
  assert.equal(
    query.toString(),
    "page=1&sort=recientes&category=tops&q=alo&size=S"
  );
});

test("active filters do not count search or sort", () => {
  assert.equal(countActiveFilters(defaultCatalogState), 0);
  assert.equal(
    countActiveFilters({
      ...defaultCatalogState,
      category: "tops",
      maxPrice: "10",
      sizes: ["M", "L"],
    }),
    4
  );
});

test("sizes sort the way people shop", () => {
  assert.deepEqual(sortSizes(["XL", "L", "S", "M", "XS", "Unitalla"]), [
    "XS",
    "S",
    "M",
    "L",
    "XL",
    "Unitalla",
  ]);
  assert.deepEqual(sortSizes(["M", "Unitalla", "CH", "G", "EG"]), [
    "CH",
    "M",
    "G",
    "EG",
    "Unitalla",
  ]);
  assert.deepEqual(sortSizes(["32", "28", "30", "M", "Única"]), [
    "M",
    "28",
    "30",
    "32",
    "Única",
  ]);
});
