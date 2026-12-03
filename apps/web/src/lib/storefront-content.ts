/**
 * Fixed homepage structure and primary nav.
 * Contacts (phone / Telegram / Instagram) are editable in admin storefront settings
 * and loaded via the public API; defaults below are the offline fallback.
 */
import {
  defaultHomepageConfig,
  defaultStorefrontSettings,
  type HomepageConfigDto,
  type StorefrontSettingsPublicDto,
} from '@bouquet-one/contracts';
import type { PrimaryNavItem } from '@/components/storefront/primary-nav';

/** Offline / API-down fallback for shop contacts and PDP perk copy. */
export const FIXED_STOREFRONT_SETTINGS: StorefrontSettingsPublicDto = defaultStorefrontSettings();

/** Homepage layout — shelves still load products dynamically by slug. */
export const FIXED_HOMEPAGE_CONFIG: HomepageConfigDto = defaultHomepageConfig();

/**
 * Real photo of the shop for «Наш магазин». Keep null until an actual photo exists —
 * generated images must not be presented as the shop.
 */
export const SHOP_PHOTO_URL: string | null = null;

/**
 * Catalog links for the side menu — not editable in admin.
 * Order: Розы → Букеты → Подарки → Открытки → Зима → Акции.
 */
export const FIXED_PRIMARY_NAV: PrimaryNavItem[] = [
  {
    id: 'rozy',
    label: 'Розы',
    href: '/catalog/roses',
  },
  {
    id: 'bukety',
    label: 'Букеты',
    href: '/catalog/bouquets',
  },
  {
    id: 'podarki',
    label: 'Подарки',
    href: '/catalog/gifts',
  },
  {
    id: 'otkrytki',
    label: 'Открытки',
    href: '/catalog/otkrytki',
  },
  {
    id: 'winter',
    label: 'Зимняя коллекция',
    href: '/zimnyaya-kollekciya',
  },
  {
    id: 'akcii',
    label: 'Акции',
    href: '/akcii',
    accent: true,
  },
];

export function getFixedStorefrontSettings(): StorefrontSettingsPublicDto {
  return FIXED_STOREFRONT_SETTINGS;
}

export function getFixedHomepageConfig(): HomepageConfigDto {
  return FIXED_HOMEPAGE_CONFIG;
}

export function getFixedPrimaryNav(): PrimaryNavItem[] {
  return FIXED_PRIMARY_NAV;
}

/** Drop «Акции» when there is nothing on sale right now. */
export function filterPrimaryNavForPromotions(
  items: PrimaryNavItem[],
  hasPromotions: boolean,
): PrimaryNavItem[] {
  if (hasPromotions) return items;
  return items.filter((item) => item.id !== 'akcii' && item.href !== '/akcii');
}
