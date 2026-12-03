-- Drop storefront NavigationMenu (header menu removed from product).

DROP TABLE IF EXISTS "navigation_menu_items";
DROP TABLE IF EXISTS "navigation_menus";

DROP TYPE IF EXISTS "NavigationPanelLayout";
DROP TYPE IF EXISTS "NavigationTargetType";