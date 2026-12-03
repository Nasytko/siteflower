/**
 * Catalog hub (/catalog) — category tiles only.
 * Budget chips live on category/taxonomy landings (see catalog-budget.ts).
 */

export type CatalogHubTileKind = 'featured' | 'compact';

export type CatalogHubTile = {
  slug: string;
  title: string;
  lead: string;
  kind: CatalogHubTileKind;
  /** Static fallback when the category has no product photo yet. */
  fallbackImage: string;
  imageAlt: string;
};

/** Four commercial categories — no stems / compositions / builder. */
export const CATALOG_HUB_TILES: readonly CatalogHubTile[] = [
  {
    slug: 'bouquets',
    title: 'Букеты',
    lead: 'Готовые букеты от наших флористов',
    kind: 'featured',
    fallbackImage: '/categories/discovery-buket-roz.png',
    imageAlt: 'Готовый букет BUKET №1',
  },
  {
    slug: 'roses',
    title: 'Розы',
    lead: 'Любимый сорт и нужное количество',
    kind: 'featured',
    fallbackImage: '/categories/discovery-roza.png',
    imageAlt: 'Розы BUKET №1',
  },
  {
    slug: 'gifts',
    title: 'Подарки',
    lead: 'Приятные дополнения к цветам',
    kind: 'compact',
    fallbackImage: '/categories/discovery-podarki.png',
    imageAlt: 'Подарки к букету',
  },
  {
    slug: 'otkrytki',
    title: 'Открытки',
    lead: 'Тёплые слова для близких',
    kind: 'compact',
    fallbackImage: '/categories/discovery-den-rozhdeniya.png',
    imageAlt: 'Открытка к букету',
  },
] as const;
