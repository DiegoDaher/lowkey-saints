import type { PrismaClient } from "../supabase/functions/_shared/generated/prisma/client.ts";
import { ShopService } from "../supabase/functions/_shared/service.ts";
import {
  cleanMedia,
  discardMedia,
  uploadMedia,
  MEDIA_TTL,
} from "../supabase/functions/_shared/storage/media.ts";
import type { ProductStorage } from "../supabase/functions/_shared/storage/adapter.ts";
import {
  productCreateInput,
  productInput,
} from "../supabase/functions/_shared/contracts.ts";
import {
  ProductModelError,
  type ModelFailure,
  type ModelRequest,
} from "../supabase/functions/_shared/product-assistant/infra/ProductModel.ts";

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
async function rejects(work: () => Promise<unknown>, status: number) {
  try {
    await work();
  } catch (error) {
    assert(
      (error as { status: number }).status === status,
      `expected ${status}: ${error}`
    );
    return;
  }
  throw new Error(`Expected rejection ${status}`);
}

export async function mediaIntegration(db: PrismaClient) {
  const actor = crypto.randomUUID();
  const objects = new Set<string>();
  let failRemove = false,
    failUpload = false;
  const storage: ProductStorage = {
    async upload(path) {
      objects.add(path);
      if (failUpload) throw new Error("uncertain");
    },
    async remove(path) {
      if (failRemove) throw new Error("offline");
      objects.delete(path);
    },
    publicUrl: (path) => "https://storage.example/" + path,
  };
  const shop = new ShopService(db);
  const bytes = new Uint8Array([255, 216, 255]);
  const upload = () => uploadMedia(db, storage, bytes, "image/jpeg", actor);
  const category = await db.category.findFirstOrThrow();
  const input = (paths: string[]) =>
    productInput.parse({
      name: "Media test",
      slug: crypto.randomUUID(),
      salePrice: "100",
      description: "",
      materials: "",
      specifications: "",
      modelHeightCm: null,
      modelSize: null,
      categoryIds: [category.id],
      images: paths.map((path) => ({ path, alt: "Foto" })),
      measurements: [],
      complementaryIds: [],
    });
  const a = await upload(),
    b = await upload();
  const draft = input([a.path, b.path]);
  assert(
    !productInput.safeParse({
      ...draft,
      images: [draft.images[0], draft.images[0]],
    }).success,
    "duplicate images rejected"
  );
  await rejects(() => discardMedia(db, a.id, crypto.randomUUID()), 404);
  await rejects(
    () => shop.saveProduct(draft, undefined, crypto.randomUUID()),
    409
  );
  const p = await shop.saveProduct(draft, undefined, actor);
  assert(
    p.images[0].path === a.path && p.images[1].position === 1,
    "ordered persistence"
  );
  await rejects(() => discardMedia(db, a.id, actor), 409);
  await rejects(
    () => shop.saveProduct({ ...draft, images: [], version: 9 }, p.id, actor),
    409
  );
  assert(
    (await db.productImage.count({ where: { productId: p.id } })) === 2,
    "conflict preserves images"
  );
  const shared = await shop.saveProduct(input([a.path]), undefined, actor);
  await shop.saveProduct({ ...draft, images: [], version: 0 }, p.id, actor);
  await cleanMedia(db, storage);
  assert(
    objects.has(a.path) && !objects.has(b.path),
    "shared image retained, removed image deleted"
  );
  await shop.saveProduct({ ...input([]), version: 0 }, shared.id, actor);
  await Promise.all([cleanMedia(db, storage), cleanMedia(db, storage)]);
  assert(!objects.has(a.path), "concurrent workers clean final reference");

  const abandoned = await upload();
  const later = new Date(Date.now() + MEDIA_TTL + 1000);
  failRemove = true;
  await cleanMedia(db, storage, later);
  let row = await db.productMediaAsset.findUniqueOrThrow({
    where: { id: abandoned.id },
  });
  assert(
    row.state === "DELETE_PENDING" &&
      row.attempts === 1 &&
      objects.has(abandoned.path),
    "retry persisted"
  );
  failRemove = false;
  await cleanMedia(db, storage, new Date(row.availableAt.getTime() + 1));
  assert(!objects.has(abandoned.path), "retry succeeds");
  const discarded = await upload();
  await discardMedia(db, discarded.id, actor);
  await discardMedia(db, discarded.id, actor);
  await rejects(
    () => shop.saveProduct(input([discarded.path]), undefined, actor),
    409
  );
  await cleanMedia(db, storage);
  assert(!objects.has(discarded.path), "discard is idempotent");

  failUpload = true;
  await rejects(upload, 502);
  failUpload = false;
  const uncertain = await db.productMediaAsset.findFirstOrThrow({
    where: { createdBy: actor, state: "UPLOADING" },
  });
  assert(objects.has(uncertain.path), "failed response preserves reservation");
  await cleanMedia(db, storage, later);
  assert(!objects.has(uncertain.path), "uncertain uploads reclaimed");

  const interrupted = await upload();
  objects.delete(interrupted.path); // Crash after external delete, before DB acknowledgement.
  await db.productMediaAsset.update({
    where: { id: interrupted.id },
    data: {
      state: "DELETING",
      lockedAt: new Date(Date.now() - 360000),
      leaseToken: "lost",
    },
  });
  await cleanMedia(db, storage);
  row = await db.productMediaAsset.findUniqueOrThrow({
    where: { id: interrupted.id },
  });
  assert(row.state === "DELETED", "stale lease and absent object recovered");

  // A storage call held open must prevent a competing save from resurrecting the path.
  const racing = await upload();
  await discardMedia(db, racing.id, actor);
  let started!: () => void, release!: () => void;
  const begun = new Promise<void>((resolve) => {
    started = resolve;
  });
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const cleanup = cleanMedia(db, {
    ...storage,
    async remove(path) {
      started();
      await hold;
      await storage.remove(path);
    },
  });
  await begun;
  try {
    await rejects(
      () => shop.saveProduct(input([racing.path]), undefined, actor),
      409
    );
  } finally {
    release();
    await cleanup;
  }
  assert(!objects.has(racing.path), "in-flight deletion cannot be referenced");

  const candidate = await upload();
  const race = await Promise.allSettled([
    shop.saveProduct(input([candidate.path]), undefined, actor),
    cleanMedia(db, storage, later),
  ]);
  const references = await db.productImage.count({
    where: { path: candidate.path },
  });
  assert(
    references ? objects.has(candidate.path) : !objects.has(candidate.path),
    "save/cleanup race never creates dangling reference"
  );
  assert(race[1].status === "fulfilled", "cleanup race completes");

  // Photo colors: only existing variant colors, renamed together with them.
  const front = await upload(),
    back = await upload();
  const colorDraft = input([front.path, back.path]);
  await rejects(
    () =>
      shop.saveProduct(
        {
          ...colorDraft,
          images: [{ ...colorDraft.images[0], color: "Negro" }],
        },
        undefined,
        actor
      ),
    400
  );
  const colored = await shop.saveProduct(colorDraft, undefined, actor);
  assert(
    colored.images.every((im) => im.color === null),
    "photos default to general"
  );
  const variant = await db.productVariant.create({
    data: {
      productId: colored.id,
      size: "M",
      color: "Negro",
      sku: "COLOR-" + crypto.randomUUID(),
    },
  });
  const tagged = await shop.saveProduct(
    {
      ...colorDraft,
      images: [
        { ...colorDraft.images[0], color: "Negro" },
        colorDraft.images[1],
      ],
      version: colored.version,
    },
    colored.id,
    actor
  );
  assert(
    tagged.images[0].color === "Negro" && tagged.images[1].color === null,
    "photo color persisted"
  );
  await rejects(
    () =>
      shop.saveProduct(
        {
          ...colorDraft,
          images: [{ ...colorDraft.images[0], color: "Rojo" }],
          version: tagged.version,
        },
        colored.id,
        actor
      ),
    400
  );
  await shop.updateVariant(variant.id, variant.version, { color: "Carbón" });
  assert(
    (
      await db.productImage.findFirstOrThrow({
        where: { productId: colored.id, path: front.path },
      })
    ).color === "Carbón",
    "renaming the last variant of a color renames its photos"
  );

  // Creating with variants: product, stock and photo colors in one step.
  const withVariants = async () => {
    const photo = await upload();
    return productCreateInput.parse({
      ...input([photo.path]),
      images: [{ path: photo.path, alt: "Foto", color: "Negro" }],
      variants: ["CH", "M"].map((size, i) => ({
        size,
        color: "Negro",
        colorHex: "#111111",
        sku: `NEW-${size}-${crypto.randomUUID()}`.toUpperCase(),
        stock: i * 3,
      })),
    });
  };
  const complete = await shop.saveProduct(
    await withVariants(),
    undefined,
    actor
  );
  const saved = await db.productVariant.findMany({
    where: { productId: complete.id },
    orderBy: { size: "asc" },
  });
  assert(
    saved.map((s) => `${s.size}:${s.stock}`).join() === "CH:0,M:3" &&
      complete.images[0].color === "Negro",
    "variants, stock and photo color created together"
  );
  // A taken SKU undoes everything, and the photo can still be used.
  const clash = await withVariants();
  clash.variants[1].sku = saved[0].sku;
  let failure: unknown;
  try {
    await shop.saveProduct(clash, undefined, actor);
  } catch (e) {
    failure = e;
  }
  assert(
    (failure as { code?: string })?.code === "P2002" &&
      (await db.product.count({ where: { slug: clash.slug } })) === 0 &&
      (await db.productVariant.count({
        where: { sku: clash.variants[0].sku },
      })) === 0 &&
      (
        await db.productMediaAsset.findFirstOrThrow({
          where: { path: clash.images[0].path },
        })
      ).state === "TEMPORARY",
    "duplicate SKU rolls back the whole product: " + failure
  );
  clash.variants[1].sku = ("NEW-" + crypto.randomUUID()).toUpperCase();
  await shop.saveProduct(clash, undefined, actor);

  for (const role of ["anon", "authenticated", "lowkey_api"]) {
    let allowed = false;
    try {
      await db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe("SET LOCAL ROLE " + role);
        await tx.productMediaAsset.findMany({ take: 1 });
      });
      allowed = true;
    } catch {
      /* expected for browser roles */
    }
    assert(allowed === (role === "lowkey_api"), "asset RLS " + role);
  }
  console.log("ADM-04 media integration assertions passed");

  // Exercise the real upload adapter and HTTP contracts, including actor forwarding on PUT.
  const { createApiHandler } =
    await import("../supabase/functions/api/handler.ts");
  await db.adminProfile.create({ data: { id: actor, role: "ADMIN" } });
  // The provider is simulated; everything around it is the real route.
  const requests: ModelRequest[] = [];
  let modelFailure: ModelFailure | null = null;
  const productModel = {
    id: "simulated",
    generate: (request: ModelRequest) => {
      requests.push(request);
      if (modelFailure)
        return Promise.reject(new ProductModelError(modelFailure, "prueba"));
      return Promise.resolve({
        data: {
          name: "Hoodie Borrador",
          description: "Hoodie con capucha.",
          specifications: "",
          categories: [category.slug],
          price: { value: 1999, source: "notas" },
          materials: { value: "Algodón", source: null },
          colors: [{ name: "Negro", hex: "#111111" }],
          variants: [
            { color: "Negro", size: "CH", stock: 2 },
            { color: "Negro", size: "M", stock: 2 },
          ],
          measurements: { source: null, rows: [] },
          modelHeightCm: null,
          modelSize: null,
          photos: [{ number: 1, color: "Negro", alt: "Vista frontal" }],
          doubts: [],
        },
        usage: { input: 1, output: 1 },
      });
    },
  };
  const authClient = {
    auth: {
      getClaims: async () => ({
        data: { claims: { sub: actor } },
        error: null,
      }),
    },
    storage: {
      from: () => ({
        upload: async (
          path: string,
          bytes: Uint8Array,
          options: { contentType: string }
        ) => {
          await storage.upload(path, bytes, options.contentType);
          return { error: null };
        },
        remove: async (paths: string[]) => {
          for (const path of paths) await storage.remove(path);
          return { error: null };
        },
        getPublicUrl: (path: string) => ({
          data: { publicUrl: storage.publicUrl(path) },
        }),
      }),
    },
  } as unknown as NonNullable<Parameters<typeof createApiHandler>[1]>;
  const handler = createApiHandler(db, authClient, null, productModel);
  const request = (
    path: string,
    method: string,
    body?: BodyInit,
    type = "application/json"
  ) =>
    handler(
      new Request("http://localhost/v1/admin" + path, {
        method,
        headers: { Authorization: "Bearer media-admin", "Content-Type": type },
        body,
      })
    );
  assert(
    (await request("/images", "POST", "invalid", "image/jpeg")).status === 400,
    "HTTP invalid signature"
  );
  const response = await request("/images", "POST", bytes, "image/jpeg");
  assert(response.status === 201, "HTTP upload succeeds");
  const uploaded = await response.json();
  assert(
    uploaded.id && uploaded.path && uploaded.url && uploaded.expiresAt,
    "additive upload contract"
  );
  const productResponse = await request(
    "/products",
    "POST",
    JSON.stringify(input([uploaded.path]))
  );
  assert(
    productResponse.status === 201,
    "POST associates actor's temporary image"
  );
  const product = await productResponse.json();
  const replacement = await (
    await request("/images", "POST", bytes, "image/jpeg")
  ).json();
  const edited = await request(
    "/products/" + product.id,
    "PUT",
    JSON.stringify({ ...input([replacement.path]), version: 0 })
  );
  assert(edited.status === 200, "PUT associates actor's temporary image");
  assert(
    (await request("/images/" + replacement.id, "DELETE")).status === 409,
    "HTTP cannot discard attached image"
  );
  const temporary = await (
    await request("/images", "POST", bytes, "image/jpeg")
  ).json();
  assert(
    (await request("/images/" + temporary.id, "DELETE")).status === 202,
    "HTTP discard accepted"
  );

  const ask = (api: typeof handler, imagePaths: string[]) =>
    api(
      new Request("http://localhost/v1/admin/products/draft", {
        method: "POST",
        headers: {
          Authorization: "Bearer media-admin",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ imagePaths, notes: "CH y M, 1999" }),
      })
    );
  const resetLimit = () =>
    db.rateLimit.deleteMany({ where: { key: { startsWith: "draft:" } } });
  const own = await upload();
  const products = await db.product.count();
  const first = await ask(handler, [own.path]);
  const proposal = await first.json();
  assert(
    first.status === 200 &&
      proposal.slug === "hoodie-borrador" &&
      proposal.salePrice === "1999" &&
      proposal.materials === "" &&
      proposal.categoryIds[0] === category.id &&
      proposal.images[0].color === "Negro" &&
      proposal.colors[0].sizes[1].sku === "LKS-HOO-BOR-NEG-M",
    "draft from photos and notes: " + JSON.stringify(proposal)
  );
  assert(
    (await db.product.count()) === products,
    "a draft never creates products"
  );
  const image = requests[0].images[0];
  assert(
    "url" in image &&
      image.url === storage.publicUrl(own.path) &&
      image.mimeType === "image/jpeg",
    "the provider receives public photo URLs"
  );
  // Save the proposal as it is and ask again: the codes must not clash.
  const created = await request(
    "/products",
    "POST",
    JSON.stringify({
      ...input([]),
      name: proposal.name,
      slug: proposal.slug,
      images: [{ path: own.path, alt: "Foto", color: "Negro" }],
      variants: proposal.colors[0].sizes.map(
        (s: { size: string; sku: string; stock: number }) => ({
          ...s,
          color: "Negro",
          colorHex: "#111111",
        })
      ),
    })
  );
  assert(created.status === 201, "the proposal can be saved");
  const other = await upload();
  const second = await (await ask(handler, [other.path])).json();
  assert(
    second.slug === "hoodie-borrador-2" &&
      second.colors[0].sizes[0].sku === "LKS-HOO-BOR-2-NEG-CH",
    "taken slug and SKUs are avoided"
  );
  // Attached, unknown, expired and foreign photos never reach the provider.
  const foreign = await uploadMedia(
    db,
    storage,
    bytes,
    "image/jpeg",
    crypto.randomUUID()
  );
  const expired = await upload();
  await db.productMediaAsset.update({
    where: { id: expired.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await resetLimit();
  const sent = requests.length;
  for (const path of [
    own.path,
    crypto.randomUUID() + ".jpg",
    expired.path,
    foreign.path,
  ])
    assert((await ask(handler, [path])).status === 409, "rejected " + path);
  assert(requests.length === sent, "rejected photos are not sent");
  for (const [kind, status] of [
    ["quota", 429],
    ["timeout", 504],
    ["blocked", 502],
    ["invalid", 502],
    ["config", 503],
    ["unavailable", 502],
  ] as const) {
    await resetLimit();
    modelFailure = kind;
    assert(
      (await ask(handler, [other.path])).status === status,
      "provider failure " + kind
    );
  }
  modelFailure = null;
  await resetLimit();
  // The window is a clock minute: do not start when it is about to end.
  const left = 60000 - (Date.now() % 60000);
  if (left < 5000) await new Promise((done) => setTimeout(done, left));
  const statuses: number[] = [];
  for (let n = 0; n < 6; n++)
    statuses.push((await ask(handler, [other.path])).status);
  assert(
    statuses.join() === "200,200,200,200,200,429",
    "draft rate limit: " + statuses
  );
  assert(
    (await ask(createApiHandler(db, authClient, null, null), [other.path]))
      .status === 503,
    "unconfigured assistant"
  );
  console.log("Product assistant integration assertions passed");
}
