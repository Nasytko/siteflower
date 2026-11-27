-- Winter collection product trait (flag, not a catalog category).
INSERT INTO "product_trait_definitions" ("id", "key", "name", "description", "sort_order", "visibility", "version", "created_at", "updated_at")
VALUES (
  'a0000000-0000-4000-8000-000000000002',
  'winter_collection',
  'Зимняя коллекция',
  'Товар входит в зимнюю коллекцию витрины',
  20,
  'VISIBLE',
  1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("key") DO NOTHING;
