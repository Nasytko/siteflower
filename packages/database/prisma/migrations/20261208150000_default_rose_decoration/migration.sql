-- Rose decoration as a shop-wide default instead of a per-product setting.
--
-- The storefront builds the «Лента» / «Упаковка» choice of a rose composition directly from this
-- directory (CatalogMapper / order pricing read the first active row of each kind, ordered by
-- sort_order then name), so creating a rose product needs no decoration configuration at all.
-- Seed one default ribbon and one default packaging here: with an empty directory the fallback
-- silently disappears and roses would be sold bare, which is exactly the gap the per-product tab
-- used to paper over.
--
-- Idempotent and non-destructive: a kind that already has any row — active or not — is left
-- completely alone, so a shop that set its own «Лента» up before this deploy keeps theirs and no
-- price, article or palette is rewritten. `erp_sku` stays NULL on purpose: the ERP article is
-- managed in admin and a placeholder article would be worse than none.

-- 1. The two default decoration types.
INSERT INTO "packaging_addons" (
  "id",
  "name",
  "kind",
  "pricing_mode",
  "surcharge_minor",
  "active",
  "sort_order",
  "version",
  "created_at",
  "updated_at"
)
SELECT
  gen_random_uuid(),
  d.name,
  d.kind,
  'FIXED'::"PackagingAddonPricingMode",
  0,
  true,
  d.sort_order,
  1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM (VALUES
  ('Лента'::VARCHAR(120), 'RIBBON'::"PackagingAddonKind", 0),
  ('Упаковка'::VARCHAR(120), 'PACKAGING'::"PackagingAddonKind", 0)
) AS d(name, kind, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM "packaging_addons" a WHERE a."kind" = d.kind
);

-- 2. Starting palette for every decoration type that has none yet (the seeded rows above, plus
-- any ribbon / packaging created after 20261207120000). Shades carry no money, so this cannot
-- move a price; the system shade «На выбор флориста» keeps the hex IS NULL invariant.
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
