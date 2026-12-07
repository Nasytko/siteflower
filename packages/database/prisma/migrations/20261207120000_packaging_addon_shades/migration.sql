-- Rose decoration shades (§ 9 of the decoration brief).
--
-- Reuses PackagingAddon as the shop-wide decoration TYPE (kind RIBBON / PACKAGING already
-- exists and already carries price + ERP article). Adds only what was missing: an
-- admin-managed palette per type, and an illustration override.
--
-- Additive only: no price is moved, no column is dropped, existing option values, carts and
-- order rows are untouched. Shades carry no money on purpose — the surcharge stays on
-- PackagingAddon / ProductOptionValue, so picking «Бежевая» instead of «Белая» cannot change
-- a total and cannot double-charge the ribbon.
--
-- Unrelated to the catalog Color dictionary dropped in 20261127140000_drop_colors: this is an
-- order attribute of one line, not a product facet, and it adds no filter or slug entity.

-- 1. Illustration override (null → the storefront built-in SVG for that kind).
ALTER TABLE "packaging_addons" ADD COLUMN IF NOT EXISTS "illustration_url" VARCHAR(1000);

-- 2. Palette.
CREATE TABLE IF NOT EXISTS "packaging_addon_shades" (
    "id" UUID NOT NULL,
    "addon_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "hex" CHAR(7),
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "packaging_addon_shades_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "packaging_addon_shades_addon_id_name_key"
  ON "packaging_addon_shades"("addon_id", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "packaging_addon_shades_addon_id_sort_order_idx"
  ON "packaging_addon_shades"("addon_id", "sort_order");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "packaging_addon_shades_addon_id_active_idx"
  ON "packaging_addon_shades"("addon_id", "active");

-- AddForeignKey
ALTER TABLE "packaging_addon_shades" DROP CONSTRAINT IF EXISTS "packaging_addon_shades_addon_id_fkey";
ALTER TABLE "packaging_addon_shades"
  ADD CONSTRAINT "packaging_addon_shades_addon_id_fkey"
  FOREIGN KEY ("addon_id") REFERENCES "packaging_addons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. Invariant: the system shade is the colourless florist-choice, every other shade has a hex.
-- Hand-written CHECK (same practice as "product_components_flower_ref_xor"): Prisma cannot
-- model it, so a future `migrate dev` diff would propose dropping it — re-add it if so.
DO $$
DECLARE
  invalid_count INTEGER;
  sample_ids TEXT;
BEGIN
  SELECT COUNT(*)::INTEGER INTO invalid_count
  FROM "packaging_addon_shades"
  WHERE ("is_system" AND "hex" IS NOT NULL) OR (NOT "is_system" AND "hex" IS NULL);

  IF invalid_count > 0 THEN
    SELECT string_agg(id::text, ', ' ORDER BY id)
    INTO sample_ids
    FROM (
      SELECT id FROM "packaging_addon_shades"
      WHERE ("is_system" AND "hex" IS NOT NULL) OR (NOT "is_system" AND "hex" IS NULL)
      ORDER BY id LIMIT 20
    ) bad;

    RAISE EXCEPTION
      'packaging_addon_shades hex/system violation: % invalid row(s). Sample ids: %. Query: SELECT id, name, hex, is_system FROM packaging_addon_shades WHERE (is_system AND hex IS NOT NULL) OR (NOT is_system AND hex IS NULL);',
      invalid_count,
      COALESCE(sample_ids, '(none)');
  END IF;
END $$;

ALTER TABLE "packaging_addon_shades" DROP CONSTRAINT IF EXISTS "packaging_addon_shades_hex_matches_system";
ALTER TABLE "packaging_addon_shades"
  ADD CONSTRAINT "packaging_addon_shades_hex_matches_system"
  CHECK (
    ("is_system" AND "hex" IS NULL)
    OR (NOT "is_system" AND "hex" IS NOT NULL)
  );

-- 4. Give every existing ribbon / packaging addon a starting palette so the storefront can
-- render the picker immediately after this deploy. Idempotent: addons that already have any
-- shade row are skipped, so re-running (or editing the palette in admin first) is safe.
WITH starter(kind, name, hex, is_system, ord) AS (
  VALUES
    ('RIBBON'::"PackagingAddonKind", 'На выбор флориста', NULL::VARCHAR, true, 0),
    ('RIBBON'::"PackagingAddonKind", 'Белая', '#F2EDE4', false, 1),
    ('RIBBON'::"PackagingAddonKind", 'Розовая', '#E4B4BE', false, 2),
    ('RIBBON'::"PackagingAddonKind", 'Красная', '#B3324A', false, 3),
    ('RIBBON'::"PackagingAddonKind", 'Бежевая', '#D8C3A5', false, 4),
    ('RIBBON'::"PackagingAddonKind", 'Сиреневая', '#C0B2D6', false, 5),
    ('RIBBON'::"PackagingAddonKind", 'Голубая', '#A9C6DE', false, 6),
    ('RIBBON'::"PackagingAddonKind", 'Мятная', '#B6D2BC', false, 7),
    ('RIBBON'::"PackagingAddonKind", 'Персиковая', '#EFC4A4', false, 8),
    ('PACKAGING'::"PackagingAddonKind", 'На выбор флориста', NULL::VARCHAR, true, 0),
    ('PACKAGING'::"PackagingAddonKind", 'Белая', '#F5F1E9', false, 1),
    ('PACKAGING'::"PackagingAddonKind", 'Бежевая', '#E0CFB6', false, 2),
    ('PACKAGING'::"PackagingAddonKind", 'Персиковая', '#F0CDB2', false, 3),
    ('PACKAGING'::"PackagingAddonKind", 'Мятная', '#C7DBCC', false, 4),
    ('PACKAGING'::"PackagingAddonKind", 'Серая', '#CFCBC4', false, 5),
    ('PACKAGING'::"PackagingAddonKind", 'Розовая', '#EBC6CD', false, 6)
)
INSERT INTO "packaging_addon_shades" ("id", "addon_id", "name", "hex", "is_system", "active", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), a."id", s.name, s.hex, s.is_system, true, s.ord, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "packaging_addons" a
JOIN starter s ON s.kind = a."kind"
WHERE a."kind" IN ('RIBBON', 'PACKAGING')
  AND NOT EXISTS (
    SELECT 1 FROM "packaging_addon_shades" e WHERE e."addon_id" = a."id"
  )
ON CONFLICT ("addon_id", "name") DO NOTHING;
