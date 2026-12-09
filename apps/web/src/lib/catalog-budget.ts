/**
 * The storefront's one money dictionary.
 *
 * A band is a **bouquet budget** — what the composition costs the buyer. On a shelf of ready
 * products that is the product's own price; on a stem shelf it is the total the builder quotes
 * for the chosen stem count. The same chip therefore means the same number on every page, which
 * is what the old three parallel band lists (PLP / rose builder / homepage) never did.
 *
 * Ranges are half-open `[minMinor, maxMinor)` in BYN minor units. Catalog URLs carry the API
 * spelling instead — *inclusive* bounds of one variant price (`?min=10000&max=14999`) — so the
 * conversion between the two lives here and nowhere else.
 */

import type { ProductListItemDto } from '@bouquet-one/contracts';
import {
  emptyKatalogSearchState,
  katalogHref,
  type KatalogSearchState,
} from '@/lib/katalog-search-params';

export type BudgetRange = {
  /** Inclusive lower bound, minor units. */
  minMinor: number;
  /** Exclusive upper bound; `null` = no ceiling. */
  maxMinor: number | null;
};

export const BUDGET_BANDS = [
  { id: 'lt100', label: 'До 100 BYN', minMinor: 0, maxMinor: 10000 },
  { id: '100-150', label: '100–150 BYN', minMinor: 10000, maxMinor: 15000 },
  { id: '150-250', label: '150–250 BYN', minMinor: 15000, maxMinor: 25000 },
  { id: 'gte250', label: 'От 250 BYN', minMinor: 25000, maxMinor: null },
] as const;

export type BudgetBand = (typeof BUDGET_BANDS)[number];
export type BudgetBandId = BudgetBand['id'];

export function isBudgetBandId(value: string): value is BudgetBandId {
  return BUDGET_BANDS.some((band) => band.id === value);
}

export function budgetBandById(id: BudgetBandId | string | null | undefined): BudgetBand | null {
  if (!id) return null;
  return BUDGET_BANDS.find((band) => band.id === id) ?? null;
}

export function budgetRangeOfBand(band: BudgetBand | null): BudgetRange | null {
  if (!band) return null;
  return { minMinor: band.minMinor, maxMinor: band.maxMinor };
}

/** URL spelling of a budget: inclusive minor bounds, exactly as the catalog API reads them. */
export function budgetRangeToQuery(range: BudgetRange | null): {
  minPriceMinor?: string;
  maxPriceMinor?: string;
} {
  const query: { minPriceMinor?: string; maxPriceMinor?: string } = {};
  if (!range) return query;
  if (range.minMinor > 0) query.minPriceMinor = String(range.minMinor);
  if (range.maxMinor != null) query.maxPriceMinor = String(range.maxMinor - 1);
  return query;
}

function parseMinorUnits(raw: string | undefined): number | null {
  if (!raw || !/^\d{1,9}$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * Budget the URL asks for, half-open. Kept independent from `BUDGET_BANDS` so a hand-written
 * `?min=&max=` still filters the shelf even when no chip matches it.
 */
export function budgetRangeFromState(state: KatalogSearchState): BudgetRange | null {
  const min = parseMinorUnits(state.minPriceMinor);
  const max = parseMinorUnits(state.maxPriceMinor);
  if (min == null && max == null) return null;
  return { minMinor: min ?? 0, maxMinor: max == null ? null : max + 1 };
}

export function priceInBudgetRange(priceMinor: bigint, range: BudgetRange | null): boolean {
  if (!range) return true;
  if (priceMinor < BigInt(range.minMinor)) return false;
  if (range.maxMinor != null && priceMinor >= BigInt(range.maxMinor)) return false;
  return true;
}

/** What a ready product costs the buyer now — the number a band is judged against. */
export function budgetOfProduct(product: ProductListItemDto): bigint | null {
  const raw = product.promotion?.salePrice.minMinor ?? product.price?.minMinor ?? null;
  if (!raw) return null;
  try {
    return BigInt(raw);
  } catch {
    return null;
  }
}

/**
 * Same test for a card. An unpriced product («цена уточняется») has no budget to compare, so it
 * survives only while the shelf is unfiltered — inventing a price for it would be a lie.
 */
export function productInBudgetRange(
  product: ProductListItemDto,
  range: BudgetRange | null,
): boolean {
  const price = budgetOfProduct(product);
  if (price == null) return range == null;
  return priceInBudgetRange(price, range);
}

/**
 * Same test for a quoted rose line. `null` means the stem carries no price, which — like an
 * unpriced card — only survives a shelf nobody filtered by money.
 */
export function quoteInBudgetRange(
  lineTotalMinor: bigint | null,
  range: BudgetRange | null,
): boolean {
  if (lineTotalMinor == null) return range == null;
  return priceInBudgetRange(lineTotalMinor, range);
}

const majorUnits = (minor: number) => String(Math.round(minor / 100));

/** Chip/heading text for a budget: the band label when one owns it, a built range otherwise. */
export function budgetRangeLabel(range: BudgetRange | null): string | null {
  if (!range) return null;
  const band = BUDGET_BANDS.find(
    (row) => row.minMinor === range.minMinor && row.maxMinor === range.maxMinor,
  );
  if (band) return band.label;
  if (range.maxMinor == null) return `От ${majorUnits(range.minMinor)} BYN`;
  if (range.minMinor <= 0) return `До ${majorUnits(range.maxMinor)} BYN`;
  return `${majorUnits(range.minMinor)}–${majorUnits(range.maxMinor)} BYN`;
}

export function activeBudgetBandId(state: KatalogSearchState): BudgetBandId | null {
  const range = budgetRangeFromState(state);
  if (!range) return null;
  return (
    BUDGET_BANDS.find(
      (band) => band.minMinor === range.minMinor && band.maxMinor === range.maxMinor,
    )?.id ?? null
  );
}

export function catalogBudgetHref(
  categorySlug: string,
  bandId: BudgetBandId | string | null,
  base: KatalogSearchState = emptyKatalogSearchState(),
): string {
  return katalogHref(categorySlug, base, {
    minPriceMinor: undefined,
    maxPriceMinor: undefined,
    ...budgetRangeToQuery(budgetRangeOfBand(budgetBandById(bandId))),
    page: 1,
  });
}

/** Bands tile the whole money line: they touch but never overlap, and leave no gap open. */
export function budgetBandsAreDisjoint(): boolean {
  if (BUDGET_BANDS[0]?.minMinor !== 0) return false;
  if (BUDGET_BANDS[BUDGET_BANDS.length - 1]?.maxMinor !== null) return false;
  for (let i = 1; i < BUDGET_BANDS.length; i += 1) {
    if (BUDGET_BANDS[i - 1]?.maxMinor !== BUDGET_BANDS[i]?.minMinor) return false;
  }
  return true;
}
