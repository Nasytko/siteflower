-- Remove the product/catalog Color (цвет / оттенок / палитра) feature entirely:
--   * product_colors join table
--   * flower_items.color_id (+ index + FK)
--   * colors dictionary table
--   * SlugEntityType.COLOR enum value (and its slug_redirects rows)
--   * 'color' catalog filter pool definition / category filter rows
--   * color keys inside catalog page rules JSON
-- Destructive: color data is not recoverable after this migration.

-- 1. Join table + FlowerItem column.
DROP TABLE IF EXISTS "product_colors";

ALTER TABLE "flower_items" DROP CONSTRAINT IF EXISTS "flower_items_color_id_fkey";
DROP INDEX IF EXISTS "flower_items_color_id_idx";
ALTER TABLE "flower_items" DROP COLUMN IF EXISTS "color_id";

-- 2. Dictionary table.
ALTER TABLE "product_components"
  DROP CONSTRAINT IF EXISTS "product_components_color_id_fkey";

ALTER TABLE "product_components"
  DROP COLUMN IF EXISTS "color_id";

DROP TABLE IF EXISTS "colors";

-- 3. Filter pool: drop 'color' definition and per-category configuration.
DELETE FROM "catalog_category_filters"
WHERE "definition_id" IN (
  SELECT "id" FROM "catalog_filter_definitions" WHERE "key" = 'color'
);
DELETE FROM "catalog_filter_definitions" WHERE "key" = 'color';

-- 4. Page rules JSON: strip color keys (no-op when keys absent).
UPDATE "catalog_categories"
SET "rules" = "rules"::jsonb
  - 'colorIds' - 'colorSlugs'
  - 'componentColorIds' - 'componentColorSlugs'
  - 'flowerColor' - 'flowerColorSlugs'
WHERE "rules" IS NOT NULL
  AND jsonb_typeof("rules"::jsonb) = 'object'
  AND ("rules"::jsonb ?| ARRAY[
    'colorIds', 'colorSlugs', 'componentColorIds', 'componentColorSlugs',
    'flowerColor', 'flowerColorSlugs'
  ]);

UPDATE "seo_landing_pages"
SET "rules" = "rules"::jsonb
  - 'colorIds' - 'colorSlugs'
  - 'componentColorIds' - 'componentColorSlugs'
  - 'flowerColor' - 'flowerColorSlugs'
WHERE jsonb_typeof("rules"::jsonb) = 'object'
  AND ("rules"::jsonb ?| ARRAY[
    'colorIds', 'colorSlugs', 'componentColorIds', 'componentColorSlugs',
    'flowerColor', 'flowerColorSlugs'
  ]);

-- 5. SlugEntityType: drop COLOR (rebuild enum).
DELETE FROM "slug_redirects" WHERE "entity_type"::text = 'COLOR';

CREATE TYPE "SlugEntityType_new" AS ENUM ('PRODUCT', 'OCCASION', 'RECIPIENT', 'CATALOG_CATEGORY', 'SEO_LANDING');
ALTER TABLE "slug_redirects"
  ALTER COLUMN "entity_type" TYPE "SlugEntityType_new"
  USING ("entity_type"::text::"SlugEntityType_new");
DROP TYPE "SlugEntityType";
ALTER TYPE "SlugEntityType_new" RENAME TO "SlugEntityType";
