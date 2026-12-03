-- Drop retired winter_collection product trait (storefront page removed; SEO redirects remain).
DELETE FROM "product_traits" WHERE "trait_id" IN (
  SELECT "id" FROM "product_trait_definitions" WHERE "key" = 'winter_collection'
);
DELETE FROM "product_trait_definitions" WHERE "key" = 'winter_collection';