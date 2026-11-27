/**
 * Storefront configuration contracts — constrained CMS, not a page builder.
 */

import type { ProductSort } from './catalog';
import type { CatalogSourceDto } from './catalog-source';
import type { LinkDestinationDto } from './link-destination';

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

export const HOMEPAGE_SECTION_KINDS = [
  'promotions',
  'autumn',
  'popular',
  'bestsellers',
  'roses',
  'gifts',
  'instagram',
  'occasions',
  'recipients',
  'discovery',
  'help',
  'delivery',
  'perks',
] as const;
export type HomepageSectionKind = (typeof HOMEPAGE_SECTION_KINDS)[number];

export type HomepageHeroDto = {
  title: string;
  subtitle: string;
  /** Public media URL or absolute path under /media or site origin */
  imageUrl: string | null;
  ctaLabel: string;
  ctaHref: string;
};

/** Full-width homepage banner height presets (CSS maps these to rem heights). */
export const HOMEPAGE_BANNER_HEIGHTS = ['compact', 'regular', 'tall'] as const;
export type HomepageBannerHeight = (typeof HOMEPAGE_BANNER_HEIGHTS)[number];

export function isHomepageBannerHeight(value: string): value is HomepageBannerHeight {
  return (HOMEPAGE_BANNER_HEIGHTS as readonly string[]).includes(value);
}

export const HOMEPAGE_BANNER_TEXT_ALIGNS = ['left', 'center'] as const;
export type HomepageBannerTextAlign = (typeof HOMEPAGE_BANNER_TEXT_ALIGNS)[number];

export function isHomepageBannerTextAlign(value: string): value is HomepageBannerTextAlign {
  return (HOMEPAGE_BANNER_TEXT_ALIGNS as readonly string[]).includes(value);
}

export const HOMEPAGE_BANNER_OVERLAYS = ['soft', 'medium', 'strong'] as const;
export type HomepageBannerOverlay = (typeof HOMEPAGE_BANNER_OVERLAYS)[number];

export function isHomepageBannerOverlay(value: string): value is HomepageBannerOverlay {
  return (HOMEPAGE_BANNER_OVERLAYS as readonly string[]).includes(value);
}

/** Trait key for the winter collection catalog flag on products. */
export const WINTER_COLLECTION_TRAIT_KEY = 'winter_collection' as const;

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

/** Single homepage banner (admin-managed; stored as heroSlides[0]). */
export type HomepageHeroSlideDto = {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string | null;
  /** Optional tighter crop for small screens. */
  mobileImageUrl?: string | null;
  ctaLabel: string;
  /** Resolved public href (storefront reads this). */
  ctaHref: string;
  /** Small line above the title, for example «Скидка». */
  kicker?: string | null;
  /** Stable CTA target; resolved into ctaHref on save. */
  ctaDestination?: LinkDestinationDto | null;
  enabled: boolean;
  sortOrder: number;
  /** ISO date — optional schedule window. */
  startsAt?: string | null;
  endsAt?: string | null;
  /** Desktop banner height preset. */
  layoutHeight?: HomepageBannerHeight | null;
  /** Mobile banner height preset. */
  layoutHeightMobile?: HomepageBannerHeight | null;
  textAlign?: HomepageBannerTextAlign | null;
  overlayStrength?: HomepageBannerOverlay | null;
};
export type HomepageSectionTheme = 'default' | 'autumn';

export type HomepageSectionDto = {
  id: string;
  kind: HomepageSectionKind;
  enabled: boolean;
  heading: string;
  sortOrder: number;
  /** Short supporting line under the heading. */
  body?: string | null;
  /** «Смотреть все» destination (resolved href). */
  viewAllHref?: string | null;
  /** Stable «Смотреть все» target; resolved into viewAllHref on save. */
  viewAllDestination?: LinkDestinationDto | null;
  /**
   * view-all link mode: auto from product source, or explicit destination/custom.
   * Omitted = treat as custom when viewAllHref set.
   */
  viewAllMode?: 'auto' | 'destination' | null;
  /** Max products to show (shelf sections). */
  limit?: number | null;
  /**
   * Product source slug: CatalogCategory / CatalogPage, or BestsellerGroup
   * (popular/autumn). Empty = built-in default for the kind.
   */
  sourceSlug?: string | null;
  /** Structured product source (preferred over raw sourceSlug). */
  productSource?: CatalogSourceDto | null;
  theme?: HomepageSectionTheme | null;
  /** Optional media for help / decorative blocks. */
  imageUrl?: string | null;
};

/** Illustrated category tiles on the homepage (no section title on the storefront). */
export type HomepageDiscoveryTileDto = {
  id: string;
  label: string;
  /** Resolved public href (storefront reads this). */
  href: string;
  /** Stable tile target; resolved into href on save. */
  destination?: LinkDestinationDto | null;
  /** Public media URL or site-relative path (e.g. /categories/…). */
  imageUrl: string;
  imageAlt: string;
  enabled: boolean;
  sortOrder: number;
};

export type HomepagePerkDto = {
  id: string;
  title: string;
  enabled: boolean;
  sortOrder: number;
};

export type HomepageConfigDto = {
  /** @deprecated Prefer heroSlides[0]; kept for migration / single-slide fallback. */
  hero: HomepageHeroDto;
  heroSlides: HomepageHeroSlideDto[];
  sections: HomepageSectionDto[];
  discoveryTiles: HomepageDiscoveryTileDto[];
  perks: HomepagePerkDto[];
  /** Manual homepage SEO overrides — empty/null → automatic local SEO defaults. */
  seoTitle: string | null;
  seoDescription: string | null;
  /** Stable H1 — independent from promo hero slides. */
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

export type UpdateHomepageConfigDto = {
  expectedVersion: number;
  hero: HomepageHeroDto;
  heroSlides: HomepageHeroSlideDto[];
  sections: HomepageSectionDto[];
  discoveryTiles: HomepageDiscoveryTileDto[];
  perks: HomepagePerkDto[];
  seoTitle?: string | null;
  seoDescription?: string | null;
  h1?: string | null;
};

/** SEO-only homepage patch (visual template stays fixed in code). */
export type UpdateHomepageSeoDto = {
  expectedVersion: number;
  seoTitle?: string | null;
  seoDescription?: string | null;
  h1?: string | null;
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

export type InstagramFeedPublicDto = {
  brandName: string;
  /** Absolute profile URL when configured. */
  profileUrl: string | null;
  /** Display handle including @, or null when Instagram is not configured. */
  handle: string | null;
  posts: InstagramPostDto[];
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

/** Discovery tiles removed from the homepage; kept empty for config shape compatibility. */
export function defaultHomepageDiscoveryTiles(): HomepageDiscoveryTileDto[] {
  return [];
}

export function defaultHomepagePerks(): HomepagePerkDto[] {
  return [
    {
      id: 'fresh',
      title: 'Свежие цветы каждый день',
      enabled: true,
      sortOrder: 10,
    },
    {
      id: 'delivery',
      title: 'Доставка по Гродно и области',
      enabled: true,
      sortOrder: 20,
    },
    {
      id: 'authorial',
      title: 'Авторские букеты с заботой',
      enabled: true,
      sortOrder: 30,
    },
    {
      id: 'payment',
      title: 'Удобная оплата при получении',
      enabled: true,
      sortOrder: 40,
    },
  ];
}

/** Single homepage banner (left half of the hero). Array shape kept for stored config compat. */
export function defaultHomepageHeroSlides(): HomepageHeroSlideDto[] {
  return [
    {
      id: 'main',
      kicker: 'Сезонная коллекция',
      title: 'Осенние букеты',
      subtitle: 'Свежая сборка с доставкой по Гродно.',
      imageUrl: '/categories/autumn-bouquet-warm.jpg',
      mobileImageUrl: null,
      ctaLabel: 'Смотреть коллекцию',
      ctaHref: '/catalog/bouquets',
      enabled: true,
      sortOrder: 10,
      startsAt: null,
      endsAt: null,
      layoutHeight: 'regular',
      layoutHeightMobile: 'regular',
      textAlign: 'left',
      overlayStrength: 'medium',
    },
  ];
}

/**
 * Storefront and admin use one banner frame.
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
  const heroSlides = defaultHomepageHeroSlides();
  const primary = heroSlides[0]!;
  return {
    hero: {
      title: primary.title,
      subtitle: primary.subtitle,
      imageUrl: primary.imageUrl,
      ctaLabel: primary.ctaLabel,
      ctaHref: primary.ctaHref,
    },
    heroSlides,
    sections: [
      {
        id: 'promotions',
        kind: 'promotions',
        enabled: true,
        heading: 'Товары на акции',
        sortOrder: 10,
        viewAllHref: '/akcii',
        limit: 5,
      },
      {
        id: 'autumn',
        kind: 'autumn',
        enabled: true,
        heading: 'Вдохновение осени',
        body: 'Тёплые букеты сезона — янтарь, бордо и сухая зелень.',
        sortOrder: 20,
        viewAllHref: '/catalog/bouquets-with-roses',
        sourceSlug: 'bukety-s-rozami',
        limit: 5,
        theme: 'autumn',
      },
      {
        id: 'popular',
        kind: 'popular',
        enabled: true,
        heading: 'Популярные букеты',
        sortOrder: 30,
        viewAllHref: '/catalog/bouquets',
        limit: 10,
      },
      {
        id: 'roses',
        kind: 'roses',
        enabled: true,
        heading: 'Розы',
        sortOrder: 40,
        viewAllHref: '/catalog/roses',
        sourceSlug: 'rozy',
        limit: 5,
      },
      {
        id: 'help',
        kind: 'help',
        enabled: true,
        heading: 'Поможем выбрать идеальный букет',
        body: 'Напишите или позвоните — подскажем по поводу, бюджету и сроку доставки.',
        sortOrder: 50,
        imageUrl: '/categories/discovery-buket-roz.png',
      },
      {
        id: 'bestsellers',
        kind: 'bestsellers',
        enabled: false,
        heading: 'Наши бестселлеры',
        sortOrder: 90,
      },
      {
        id: 'gifts',
        kind: 'gifts',
        enabled: false,
        heading: 'Подарки',
        sortOrder: 91,
      },
      {
        id: 'instagram',
        kind: 'instagram',
        enabled: false,
        heading: 'В Instagram',
        sortOrder: 92,
      },
    ],
    discoveryTiles: defaultHomepageDiscoveryTiles(),
    perks: defaultHomepagePerks(),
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

/** Main storefront navigation — independent of CatalogCategory tree. */
export const NAVIGATION_TARGET_TYPES = [
  'CATEGORY',
  'PROMOTIONS',
  'BESTSELLERS',
  'PAGE',
  'CUSTOM_URL',
  'GROUP',
  'PRODUCT',
] as const;
export type NavigationTargetType = (typeof NAVIGATION_TARGET_TYPES)[number];

/** Named SVG icons available for navigation group headers. */
export const NAVIGATION_ICON_KEYS = [
  'bouquet',
  'flower',
  'leaf',
  'heart',
  'gift',
  'sale',
  'size',
  'color',
  'arrow',
] as const;
export type NavigationIconKey = (typeof NAVIGATION_ICON_KEYS)[number];

export function isNavigationIconKey(value: string): value is NavigationIconKey {
  return (NAVIGATION_ICON_KEYS as readonly string[]).includes(value);
}

/** Dropdown presentation for a root NavigationMenuItem. */
export const NAVIGATION_PANEL_LAYOUTS = ['COLUMNS', 'TILES'] as const;
export type NavigationPanelLayout = (typeof NAVIGATION_PANEL_LAYOUTS)[number];

export function isNavigationPanelLayout(value: string): value is NavigationPanelLayout {
  return (NAVIGATION_PANEL_LAYOUTS as readonly string[]).includes(value);
}

export const NAVIGATION_PAGE_KEYS = [
  'bukety',
  'cvety',
  'povod',
  'dostavka',
  'o-nas',
  'kontakty',
  'akcii',
] as const;
export type NavigationPageKey = (typeof NAVIGATION_PAGE_KEYS)[number];

export const MAIN_NAVIGATION_MENU_KEY = 'main';

export type NavigationMenuItemPublicDto = {
  id: string;
  label: string;
  /** Empty for GROUP headers. */
  href: string;
  accent: boolean;
  openInNewTab: boolean;
  iconKey: string | null;
  /** Meaningful on root items — COLUMNS (text groups) or TILES (photo grid). */
  panelLayout: NavigationPanelLayout;
  /** Resolved public image URL for TILES (or null). */
  imageUrl: string | null;
  targetType: NavigationTargetType;
  children: NavigationMenuItemPublicDto[];
};

export type NavigationMenuPublicDto = {
  key: string;
  items: NavigationMenuItemPublicDto[];
};

export type NavigationMenuItemAdminDto = {
  id: string;
  parentId: string | null;
  label: string;
  targetType: NavigationTargetType;
  targetId: string | null;
  customHref: string | null;
  iconKey: string | null;
  panelLayout: NavigationPanelLayout;
  mediaAssetId: string | null;
  /** Resolved preview image URL (explicit media or PRODUCT primary fallback). */
  imageUrl: string | null;
  /** Resolved preview href for admin UI (may be `#` when unavailable / GROUP). */
  href: string;
  sortOrder: number;
  enabled: boolean;
  openInNewTab: boolean;
  accent: boolean;
  version: number;
  /** Human target summary, e.g. "Категория · Розы". */
  targetLabel: string;
  /**
   * True when the target cannot be shown on the storefront
   * (e.g. CATEGORY → HIDDEN/deleted). Item is kept for admin; storefront hides it.
   */
  unavailable: boolean;
  /** Admin warning when unavailable. */
  unavailableReason: string | null;
  children: NavigationMenuItemAdminDto[];
};

/** Resolve whether a CATEGORY nav target is storefront-visible. */
export function navigationCategoryTargetAvailability(
  category: { name: string; visibility: string } | null | undefined,
): { available: boolean; reason: string | null; targetLabel: string } {
  if (!category) {
    return {
      available: false,
      reason: 'Категория удалена — пункт не показывается на витрине',
      targetLabel: 'Категория · (удалена)',
    };
  }
  if (category.visibility === 'HIDDEN') {
    return {
      available: false,
      reason: 'Категория скрыта — пункт не показывается на витрине',
      targetLabel: `Категория · ${category.name} (скрыта)`,
    };
  }
  return {
    available: true,
    reason: null,
    targetLabel: `Категория · ${category.name}`,
  };
}

export type NavigationMenuAdminDto = {
  id: string;
  key: string;
  name: string;
  version: number;
  items: NavigationMenuItemAdminDto[];
};

export type NavigationTargetOptionDto = {
  id: string;
  label: string;
  /** Preview path for the target. */
  href: string;
};

const PAGE_HREFS: Record<NavigationPageKey, string> = {
  bukety: '/catalog/bouquets',
  cvety: '/catalog/stems',
  povod: '/povod',
  dostavka: '/dostavka',
  'o-nas': '/o-nas',
  kontakty: '/kontakty',
  akcii: '/akcii',
};

export function isNavigationTargetType(value: string): value is NavigationTargetType {
  return (NAVIGATION_TARGET_TYPES as readonly string[]).includes(value);
}

export function isNavigationPageKey(value: string): value is NavigationPageKey {
  return (NAVIGATION_PAGE_KEYS as readonly string[]).includes(value);
}

export function navigationPageHref(pageKey: string): string | null {
  if (!isNavigationPageKey(pageKey)) return null;
  return PAGE_HREFS[pageKey];
}

/**
 * Validate custom menu href.
 * Internal paths must start with `/` (not `//`). External must be https.
 */
export function validateNavigationCustomHref(raw: string): string {
  const href = raw.trim();
  if (!href) throw new Error('NAV_HREF_EMPTY');
  const lower = href.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    throw new Error('NAV_HREF_UNSAFE');
  }
  if (href.startsWith('/')) {
    if (href.startsWith('//')) throw new Error('NAV_HREF_UNSAFE');
    return href;
  }
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:') throw new Error('NAV_HREF_UNSAFE');
    return url.toString();
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('NAV_HREF_')) throw err;
    throw new Error('NAV_HREF_INVALID');
  }
}

/** @deprecated Re-export — prefer catalogPublicHref from public-routes. */
export { categoryPublicHref, catalogPublicHref, productPublicHref } from './public-routes';
