-- Optional color per product photo. NULL = general photo shared by every color.
ALTER TABLE "ProductImage" ADD COLUMN "color" TEXT;
CREATE INDEX "ProductImage_productId_color_idx" ON "ProductImage" ("productId", "color");

-- Best-effort backfill: imported alt texts read "… color <Nombre>, vista …".
-- Pick the longest variant color of the same product named in the alt text.
UPDATE "ProductImage" im
SET "color" = match.color
FROM (
  SELECT DISTINCT ON (i.id) i.id, v.color
  FROM "ProductImage" i
  JOIN "ProductVariant" v ON v."productId" = i."productId"
  WHERE i.alt ILIKE '%color ' || v.color || '%'
  ORDER BY i.id, length(v.color) DESC
) AS match
WHERE im.id = match.id;
