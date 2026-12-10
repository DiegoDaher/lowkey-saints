-- Simulated purchase costs so the finance dashboard has data to show.
-- Only products without a cost get one, so real costs are never overwritten
-- and running it on an empty database (tests, fresh installs) does nothing.
-- Products are assigned by name order to a repeating pattern that covers
-- every dashboard state; the exact ratio varies per product.
WITH ranked AS (
  SELECT
    p."id",
    p."salePrice",
    row_number() OVER (ORDER BY p."name", p."id") % 7 AS bucket,
    abs(hashtext(p."id")) % 13 AS jitter
  FROM "Product" p
  WHERE NOT EXISTS (
    SELECT 1 FROM "ProductCost" c WHERE c."productId" = p."id"
  )
),
priced AS (
  SELECT
    "id",
    CASE
      WHEN bucket = 0 THEN NULL                          -- stays "Sin costo"
      WHEN bucket = 3 THEN 1.04 + jitter / 100.0          -- loss
      WHEN bucket IN (5, 6) THEN 0.72 + jitter / 200.0    -- margin under 30 %
      ELSE 0.42 + jitter / 100.0                          -- healthy margin
    END AS ratio,
    "salePrice"
  FROM ranked
)
INSERT INTO "ProductCost" ("productId", "costPrice", "updatedAt")
SELECT "id", round("salePrice" * ratio, 0), CURRENT_TIMESTAMP
FROM priced
WHERE ratio IS NOT NULL
ON CONFLICT ("productId") DO NOTHING;
