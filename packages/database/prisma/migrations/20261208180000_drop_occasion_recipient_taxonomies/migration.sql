-- =============================================================================
-- Удаление справочников «Повод» / «К празднику» / «Кому».
--
-- НЕОБРАТИМО. Откат — только дамп, снятый ./backup.sh pre-migrate до
-- migrate:deploy (deploy.sh делает его сам; см. docs/release-runbook.md).
--
-- Таблицы: occasions (Повод + К празднику, различались OccasionKind),
--          recipients, product_occasions, product_recipients.
--
-- Не трогается:
--   * orders.recipient_name / recipient_phone_e164 — это данные получателя
--     доставки, а не справочник «Кому»;
--   * типы enum "SlugEntityType" (значения OCCASION/RECIPIENT остаются метками —
--     PostgreSQL не умеет удалять значение enum внутри транзакции) и
--     "SeoLandingStatus" (именно так лежит в БД тип CatalogPageStatus).
-- =============================================================================

-- 1. Правила страниц каталога больше не могут фильтровать по поводам/получателям:
--    id уйдут вместе со справочником, и такие страницы тихо отдали бы пустой список.
UPDATE "catalog_categories"
SET "rules" = "rules" - 'occasionIds' - 'occasionSlugs' - 'recipientIds' - 'recipientSlugs'
WHERE "rules" ?| array['occasionIds', 'occasionSlugs', 'recipientIds', 'recipientSlugs'];

UPDATE "seo_landing_pages"
SET "rules" = "rules" - 'occasionIds' - 'occasionSlugs' - 'recipientIds' - 'recipientSlugs'
WHERE "rules" ?| array['occasionIds', 'occasionSlugs', 'recipientIds', 'recipientSlugs'];

-- 2. Пресеты фильтров категорий (catalog_category_filters.category_id и
--    .definition_id оба NO ACTION) — снимаем ссылки до удаления определений.
DELETE FROM "catalog_category_filters"
WHERE "definition_id" IN (
  SELECT "id" FROM "catalog_filter_definitions" WHERE "key" IN ('occasion', 'recipient')
);

DELETE FROM "catalog_filter_definitions" WHERE "key" IN ('occasion', 'recipient');

-- 3. Редиректы старых SEO-ссылок: /povod/*, /k-prazdniku/*, /komu/* теперь 404,
--    поэтому строки-источники удаляются, а не переадресуются на /catalog.
DELETE FROM "slug_redirects" WHERE "entity_type"::text IN ('OCCASION', 'RECIPIENT');

-- 4. Сами справочники (порядок: связи → сущности).
DROP TABLE IF EXISTS "product_occasions";
DROP TABLE IF EXISTS "product_recipients";
DROP TABLE IF EXISTS "occasions";
DROP TABLE IF EXISTS "recipients";

DROP TYPE IF EXISTS "OccasionKind";
