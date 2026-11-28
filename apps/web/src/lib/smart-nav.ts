/**
 * Storefront address helpers + flat primary nav (no dropdowns).
 */

import type { PrimaryNavItem } from '@/components/storefront/primary-nav';
import {
  filterPrimaryNavForPromotions,
  getFixedPrimaryNav,
} from '@/lib/storefront-content';

/**
 * Short street line for the utility bar (drop postal / city suffix when present).
 */
export function shortShopAddress(address: string | null | undefined): string | null {
  if (!address?.trim()) return null;
  const cleaned = address
    .replace(/,\s*\d{6}\s*$/u, '')
    .replace(/,\s*г\.\s*Гродно\s*$/iu, '')
    .trim();
  return cleaned || address.trim();
}

/** Yandex Maps search URL — works in browser and opens the app when installed. */
export function yandexMapsHref(address: string): string {
  return `https://yandex.by/maps/?text=${encodeURIComponent(address)}`;
}

/**
 * Primary header nav — fixed flat links from storefront-content.
 * Pass `hasPromotions: false` to hide «Акции» when the promo shelf is empty.
 */
export function buildSmartPrimaryNav(options?: {
  hasPromotions?: boolean;
}): PrimaryNavItem[] {
  return filterPrimaryNavForPromotions(
    getFixedPrimaryNav(),
    options?.hasPromotions !== false,
  );
}
