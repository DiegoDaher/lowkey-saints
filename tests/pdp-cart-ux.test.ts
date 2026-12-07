import { test } from "node:test";
import assert from "node:assert/strict";
import {
  colorGallery,
  initialVariantId,
} from "../src/modules/catalog/domain/variant-gallery";
import {
  formatPhoneInput,
  orderErrorMessage,
  validateOrderForm,
} from "../src/modules/orders/domain/order-form";
import {
  addLine,
  cartLineFor,
  emptyCart,
  removeLine,
  restoreLine,
} from "../src/modules/orders/domain/cart";

const img = (position: number, color: string | null) => ({
  id: `i${position}`,
  url: `/p${position}.webp`,
  alt: `Foto ${position}`,
  color,
  position,
});

test("gallery shows the color's photos first, then general ones", () => {
  const images = [
    img(3, null),
    img(0, "Negro"),
    img(1, "Café"),
    img(2, "Café"),
  ];
  assert.deepEqual(
    colorGallery(images, "Café").map((i) => i.id),
    ["i1", "i2", "i3"]
  );
  assert.deepEqual(
    colorGallery(images, "Negro").map((i) => i.id),
    ["i0", "i3"]
  );
  // No photo for the color and no general photo: show everything.
  assert.deepEqual(
    colorGallery([img(1, "Café"), img(0, "Negro")], "Azul").map((i) => i.id),
    ["i0", "i1"]
  );
  assert.deepEqual(colorGallery(images, undefined).length, 4);
});

test("product page opens on the first variant with stock", () => {
  assert.equal(
    initialVariantId([
      { id: "a", stock: 0 },
      { id: "b", stock: 0, isArchived: true },
      { id: "c", stock: 2 },
    ]),
    "c"
  );
  assert.equal(initialVariantId([{ id: "a", stock: 0 }]), "a");
  assert.equal(initialVariantId([]), "");
});

test("order form explains what to fix", () => {
  assert.deepEqual(
    validateOrderForm({ name: "Ana", phone: "618 123 4567" }),
    {}
  );
  assert.deepEqual(
    validateOrderForm({ name: "Ana", phone: "+52 (618) 123-4567" }),
    {}
  );
  const empty = validateOrderForm({ name: " ", phone: "" });
  assert.match(empty.name ?? "", /nombre/);
  assert.match(empty.phone ?? "", /teléfono/);
  assert.match(
    validateOrderForm({ name: "Ana", phone: "618 123" }).phone ?? "",
    /10 dígitos/
  );
  assert.match(
    validateOrderForm({ name: "Ana", phone: "618-ABC-4567" }).phone ?? "",
    /solo números/
  );
});

test("phone input groups ten digits as typed", () => {
  assert.equal(formatPhoneInput("618"), "618");
  assert.equal(formatPhoneInput("6181234"), "618 123 4");
  assert.equal(formatPhoneInput("6181234567"), "618 123 4567");
  // International or punctuated input is left alone.
  assert.equal(formatPhoneInput("+52 618"), "+52 618");
  assert.equal(formatPhoneInput("526181234567"), "526181234567");
});

test("order errors never expose SKUs or raw API text", () => {
  const stock = orderErrorMessage(
    409,
    "Existencias insuficientes para HD-M-NEG"
  );
  assert.doesNotMatch(stock, /HD-M-NEG/);
  assert.match(stock, /existencias/);
  assert.match(orderErrorMessage(409, "Producto no disponible"), /Quítala/);
  assert.match(orderErrorMessage(400, "Datos inválidos"), /nombre y teléfono/);
  assert.match(orderErrorMessage(undefined, "Failed to fetch"), /conexión/);
  assert.match(orderErrorMessage(500, "boom"), /unos minutos/);
});

test("cart line keeps the photo of the chosen color", () => {
  const line = cartLineFor(
    {
      slug: "hoodie",
      name: "Hoodie",
      salePrice: "100",
      images: [img(1, "Café"), img(0, null)],
    },
    { id: "v", size: "M", color: "Café" },
    3
  );
  assert.equal(line.image, "/p1.webp");
  const general = cartLineFor(
    {
      slug: "h",
      name: "H",
      salePrice: "1",
      images: [img(1, "Café"), img(0, null)],
    },
    { id: "v", size: "M", color: "Negro" },
    3
  );
  assert.equal(general.image, "/p0.webp");
});

test("undo puts a removed line back in place without extending the hold", () => {
  const base = {
    slug: "s",
    name: "N",
    size: "M",
    color: "C",
    priceCents: 100,
    maxQuantity: 5,
  };
  let state = addLine(emptyCart, { ...base, variantId: "a" }, 1000);
  state = addLine(state, { ...base, variantId: "b" }, 2000);
  state = addLine(state, { ...base, variantId: "c" }, 3000);
  const removed = state.items[1];
  const after = removeLine(state, "b");
  const restored = restoreLine(after, removed, 1, state.heldAt);
  assert.deepEqual(
    restored.items.map((i) => i.variantId),
    ["a", "b", "c"]
  );
  assert.equal(restored.heldAt, 3000);
  // Removing the last line clears the hold; undo brings the old one back.
  const lone = addLine(emptyCart, { ...base, variantId: "z" }, 5000);
  const cleared = removeLine(lone, "z");
  assert.equal(cleared.heldAt, null);
  assert.equal(
    restoreLine(cleared, lone.items[0], 0, lone.heldAt).heldAt,
    5000
  );
  // Already back in the bag (added again): nothing changes.
  assert.equal(restoreLine(state, removed, 1, state.heldAt), state);
});

test("image viewer zoom, pan and swipe math", async () => {
  const z = await import("../src/components/shop/zoom");
  assert.equal(z.clampZoom(5), 3);
  assert.equal(z.clampZoom(0.2), 1);
  // At 2x on a 400x500 stage the image can move half its extra size.
  assert.deepEqual(
    z.clampPan({ x: 500, y: -500 }, 2, { width: 400, height: 500 }),
    { x: 200, y: -250 }
  );
  assert.deepEqual(
    z.clampPan({ x: 30, y: 30 }, 1, { width: 400, height: 500 }),
    {
      x: 0,
      y: 0,
    }
  );
  assert.equal(z.pinchZoom(1, 100, 200), 2);
  assert.equal(z.pinchZoom(2, 100, 10), 1);
  assert.equal(z.swipeDirection(-80, 10), 1);
  assert.equal(z.swipeDirection(80, 10), -1);
  assert.equal(z.swipeDirection(-30, 0), 0);
  assert.equal(z.swipeDirection(-80, 70), 0);
  assert.equal(z.wrapIndex(-1, 4), 3);
  assert.equal(z.wrapIndex(4, 4), 0);
});
