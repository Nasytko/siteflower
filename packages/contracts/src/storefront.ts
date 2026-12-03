/**
 * Storefront configuration contracts — constrained CMS, not a page builder.
 */

import type { ProductSort } from './catalog';

export type { ProductSort };
/** `PRODUCT_SORTS` / `isProductSort` live in ./catalog and are re-exported by the package index. */
export type { CatalogSourceDto } from './catalog-source';
export type { LinkDestinationDto } from './link-destination';

export const TAXONOMY_LANDING_KINDS = [
  'flower',
  'occasion',
  'holiday',
  'recipient',
] as const;
export type TaxonomyLandingKind = (typeof TAXONOMY_LANDING_KINDS)[number];

/** Homepage rose/bouquet budget chips (half-open, minor units). */
export const HOME_BUDGET_BANDS = [
  { id: 'all', label: 'Все', minMinor: null, maxMinor: null },
  { id: 'lt50', label: 'До 50 BYN', minMinor: null, maxMinor: 5000 },
  { id: '50-100', label: '50–100 BYN', minMinor: 5000, maxMinor: 10000 },
  { id: '100-200', label: '100–200 BYN', minMinor: 10000, maxMinor: 20000 },
  { id: 'gte200', label: 'От 200 BYN', minMinor: 20000, maxMinor: null },
] as const;

export type HomeBudgetBandId = (typeof HOME_BUDGET_BANDS)[number]['id'];

export function isHomeBudgetBandId(value: string): value is HomeBudgetBandId {
  return HOME_BUDGET_BANDS.some((band) => band.id === value);
}

export function priceInBudgetBand(priceMinor: bigint, bandId: HomeBudgetBandId): boolean {
  const band = HOME_BUDGET_BANDS.find((row) => row.id === bandId);
  if (!band) return true;
  if (band.minMinor !== null && priceMinor < BigInt(band.minMinor)) return false;
  if (band.maxMinor !== null && priceMinor >= BigInt(band.maxMinor)) return false;
  return true;
}

/** Rose stem qty chips used on the homepage and roses catalog. */
export const ROSE_QTY_CHIPS = [11, 15, 21, 25, 51] as const;

/**
 * Homepage hero background only — storefront copy (kicker / lead / CTA) is fixed in code.
 * Stored as a one-item `heroSlides` array for JSON compat.
 */
export type HomepageHeroSlideDto = {
  id: string;
  imageUrl: string | null;
  enabled: boolean;
  sortOrder: number;
};

export type HomepageConfigDto = {
  heroSlides: HomepageHeroSlideDto[];
  /** Manual homepage SEO overrides — empty/null → automatic local SEO defaults. */
  seoTitle: string | null;
  seoDescription: string | null;
  /** Stable H1 — independent from the hero photo. */
  h1: string | null;
};

/** Default local SEO for the homepage (Grodno flower delivery). */
export const DEFAULT_HOMEPAGE_SEO_TITLE =
  'Цветы в Гродно с бесплатной доставкой | BUKET №1';
export const DEFAULT_HOMEPAGE_SEO_DESCRIPTION =
  'Выберите букет или цветы поштучно в BUKET №1. Бесплатная доставка в черте Гродно. Условия доставки за город уточняйте отдельно';
export const DEFAULT_HOMEPAGE_H1 = 'Цветы и букеты с доставкой в Гродно';

export const HOMEPAGE_BRAND_ALTERNATE_NAMES = ['Букет №1', 'Букет номер один'] as const;

export function resolveHomepageSeo(input: {
  seoTitle?: string | null;
  seoDescription?: string | null;
  h1?: string | null;
}): { title: string; description: string; h1: string } {
  return {
    title: input.seoTitle?.trim() || DEFAULT_HOMEPAGE_SEO_TITLE,
    description: input.seoDescription?.trim() || DEFAULT_HOMEPAGE_SEO_DESCRIPTION,
    h1: input.h1?.trim() || DEFAULT_HOMEPAGE_H1,
  };
}

export type HomepageConfigAdminDto = HomepageConfigDto & {
  version: number;
  updatedAt: string;
};

export type StorefrontSettingsPublicDto = {
  brandName: string;
  city: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  workingHours: string | null;
  deliverySummary: string | null;
  aboutSummary: string | null;
  instagramUrl: string | null;
  telegramUrl: string | null;
  substitutionNote: string | null;
  /** wa.me / api.whatsapp.com link for «Заказать в WhatsApp». */
  whatsappUrl: string | null;
  /** Product page perk: delivery outside the city. */
  outOfCityDeliveryNote: string | null;
  /** Product page perk: photo of the bouquet before sending. */
  photoReportNote: string | null;
  packagingNote: string | null;
  packagingImageUrl: string | null;
};

export type StorefrontSettingsAdminDto = StorefrontSettingsPublicDto & {
  version: number;
  updatedAt: string;
};

export type UpdateStorefrontSettingsDto = Partial<StorefrontSettingsPublicDto> & {
  expectedVersion: number;
};

/** SEO-only homepage patch (visual template stays fixed in code). */
export type UpdateHomepageSeoDto = {
  expectedVersion: number;
  seoTitle?: string | null;
  seoDescription?: string | null;
  h1?: string | null;
};

/** Replace the single hero background photo. */
export type UpdateHomepageHeroSlidesDto = {
  expectedVersion: number;
  heroSlides: HomepageHeroSlideDto[];
};

/** Curated Instagram post (admin + public share the same shape). */
export type InstagramPostDto = {
  id: string;
  imageUrl: string;
  postUrl: string | null;
  caption: string | null;
  enabled: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type CreateInstagramPostDto = {
  imageUrl: string;
  postUrl?: string | null;
  caption?: string | null;
  enabled?: boolean;
  sortOrder?: number;
};

export type UpdateInstagramPostDto = {
  imageUrl?: string;
  postUrl?: string | null;
  caption?: string | null;
  enabled?: boolean;
  sortOrder?: number;
};

export type ReorderInstagramPostsDto = {
  orderedIds: string[];
};

/**
 * Extract `@handle` from a profile URL or raw handle string.
 * Returns null when nothing usable is found.
 */
export function parseInstagramHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const atMatch = trimmed.match(/^@([A-Za-z0-9._]{1,30})$/);
  if (atMatch) return `@${atMatch[1]}`;
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (!/instagram\.com$/i.test(url.hostname.replace(/^www\./, ''))) {
      // Still allow bare host forms
      if (!url.hostname.toLowerCase().includes('instagram.com')) return null;
    }
    const part = url.pathname.split('/').filter(Boolean)[0];
    if (!part || part.length > 30) return null;
    if (!/^[A-Za-z0-9._]+$/.test(part)) return null;
    return `@${part}`;
  } catch {
    return null;
  }
}

export type TaxonomyPublicDto = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  kind: TaxonomyLandingKind;
  seo: {
    seoTitle: string | null;
    seoDescription: string | null;
    noIndex: boolean;
    resolvedTitle: string;
    resolvedDescription: string;
  };
};

export type SitemapEntryDto = {
  path: string;
  updatedAt: string | null;
  /** When true, page should be noindexed (still listed only if useful for discovery — prefer omit) */
  noIndex?: boolean;
};

export type ProductResolveDto = {
  product: import('./catalog').ProductPublicDto;
  /** True when request slug was an old alias resolved via SlugRedirect */
  redirectedFrom: string | null;
  canonicalSlug: string;
};

/** Default hero photo (bundled asset until admin uploads a real one). */
export function defaultHomepageHeroSlides(): HomepageHeroSlideDto[] {
  return [
    {
      id: 'main',
      imageUrl: '/categories/autumn-bouquet-warm.jpg',
      enabled: true,
      sortOrder: 10,
    },
  ];
}

/**
 * Storefront and admin use one hero photo.
 * Extra historical slides are ignored (first by sortOrder wins).
 */
export function homepageHeroSlidesForDisplay(
  slides: HomepageHeroSlideDto[],
): HomepageHeroSlideDto[] {
  const list = [...slides].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  if (list.length > 0) return list.slice(0, 1);
  return defaultHomepageHeroSlides();
}

export function defaultHomepageConfig(): HomepageConfigDto {
  return {
    heroSlides: defaultHomepageHeroSlides(),
    seoTitle: null,
    seoDescription: null,
    h1: null,
  };
}

export function defaultStorefrontSettings(): StorefrontSettingsPublicDto {
  return {
    brandName: 'BUKET №1',
    city: 'Гродно',
    phone: '+375 (29) 798-22-22',
    email: null,
    address: 'пр-т Янки Купалы, 67А, г. Гродно, 230000',
    workingHours: '9:00–21:00',
    deliverySummary:
      'Доставляем букеты по Гродно каждый час с 9:00 до 21:00. Ближайший слот — не раньше чем через час. Вне рабочего времени можно согласовать доставку с менеджером.',
    aboutSummary:
      'BUKET №1 — цветочный магазин в Гродно. Собираем букеты, которые хочется дарить: свежие цветы, аккуратная сборка, понятная доставка.',
    instagramUrl: 'https://www.instagram.com/buket_n1/',
    telegramUrl: null,
    substitutionNote:
      'Цветы — сезонный продукт. Отдельные позиции могут быть заменены на равноценные с сохранением стиля, палитры и стоимости букета.',
    whatsappUrl: null,
    outOfCityDeliveryNote: 'Доставка за пределы Гродно — по согласованию с менеджером.',
    photoReportNote: 'По запросу пришлём фото собранного букета перед отправкой.',
    packagingNote: null,
    packagingImageUrl: null,
  };
}

/** @deprecated Re-export — prefer catalogPublicHref from public-routes. */
export { categoryPublicHref, catalogPublicHref, productPublicHref } from './public-routes';
