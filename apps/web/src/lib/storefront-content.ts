/**
 * Fixed storefront templates — not editable in admin.
 * Contacts, homepage structure and primary nav live here.
 */
import {
  defaultHomepageConfig,
  defaultStorefrontSettings,
  type HomepageConfigDto,
  type StorefrontSettingsPublicDto,
} from '@bouquet-one/contracts';
import type { PrimaryNavItem } from '@/components/storefront/primary-nav';

/** Shop contacts & PDP perk copy — edit in code / redeploy. */
export const FIXED_STOREFRONT_SETTINGS: StorefrontSettingsPublicDto = defaultStorefrontSettings();

/** Homepage layout — shelves still load products dynamically by slug. */
export const FIXED_HOMEPAGE_CONFIG: HomepageConfigDto = defaultHomepageConfig();

/**
 * Flat primary nav — no dropdowns, not editable in admin.
 * Order: Акции → Зима → Розы → Букеты → Подарки → Открытки.
 */
export const FIXED_PRIMARY_NAV: PrimaryNavItem[] = [
  {
    id: 'akcii',
    label: 'Акции',
    href: '/akcii',
    accent: true,
  },
  {
    id: 'winter',
    label: 'Зимняя коллекция',
    href: '/zimnyaya-kollekciya',
    winter: true,
  },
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
