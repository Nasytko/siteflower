/**
 * Shared bouquet budget chips for category / taxonomy landings.
 * Uses existing PLP `?min` / `?max` (minor units, inclusive API bounds).
 * Bands are adjacent without overlap.
 */

import {
  emptyKatalogSearchState,
  katalogHref,
  type KatalogSearchState,
} from '@/lib/katalog-search-params';

export const CATALOG_BUDGET_BANDS = [
  { id: 'lt100', label: 'До 100 BYN', minPriceMinor: undefined, maxPriceMinor: '9999' },
  { id: '100-150', label: '100–150 BYN', minPriceMinor: '10000', maxPriceMinor: '14999' },
  { id: '150-250', label: '150–250 BYN', minPriceMinor: '15000', maxPriceMinor: '24999' },
  { id: 'gte250', label: 'От 250 BYN', minPriceMinor: '25000', maxPriceMinor: undefined },
] as const;

export type CatalogBudgetBandId = (typeof CATALOG_BUDGET_BANDS)[number]['id'];

export function catalogBudgetHref(
  categorySlug: string,
  bandId: CatalogBudgetBandId,
  base: KatalogSearchState = emptyKatalogSearchState(),
): string {
  const band = CATALOG_BUDGET_BANDS.find((row) => row.id === bandId);
  if (!band) return katalogHref(categorySlug, base, { minPriceMinor: undefined, maxPriceMinor: undefined });
  return katalogHref(categorySlug, base, {
    minPriceMinor: band.minPriceMinor,
    maxPriceMinor: band.maxPriceMinor,
    page: 1,
  });
}

export function activeCatalogBudgetId(state: KatalogSearchState): CatalogBudgetBandId | null {
  const min = state.minPriceMinor ?? undefined;
  const max = state.maxPriceMinor ?? undefined;
  for (const band of CATALOG_BUDGET_BANDS) {
    if ((band.minPriceMinor ?? undefined) === min && (band.maxPriceMinor ?? undefined) === max) {
      return band.id;
    }
  }
  return null;
}

export function catalogBudgetBandsAreDisjoint(): boolean {
  const edges = CATALOG_BUDGET_BANDS.map((band) => ({
    min: band.minPriceMinor ? Number(band.minPriceMinor) : Number.NEGATIVE_INFINITY,
    max: band.maxPriceMinor ? Number(band.maxPriceMinor) : Number.POSITIVE_INFINITY,
  }));
  for (let i = 1; i < edges.length; i += 1) {
    if (edges[i]!.min <= edges[i - 1]!.max) return false;
  }
  return true;
}
