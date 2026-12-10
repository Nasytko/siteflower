'use client';

import { useMemo, useState } from 'react';
import {
  clampLineQuantity,
  type CatalogCategoryFilterPublicDto,
  type CatalogListingKind,
  type ProductListItemDto,
} from '@bouquet-one/contracts';
import { budgetRangeLabel, quoteInBudgetRange, type BudgetRange } from '@/lib/catalog-budget';
import { katalogHref, roseCountLabel, type KatalogSearchState } from '@/lib/katalog-search-params';
import { bandQuantityForStems, maxQtyUnderBudget, quoteQuickBuy } from '@/lib/quick-buy';
import { KatalogFiltersPanel } from './katalog-filters-panel';
import { RoseBouquetBuilder, type QuotedStem } from './rose-bouquet-builder';

/** 15 роз — the classic odd bouquet, and the count a fresh visitor is most likely to keep. */
const DEFAULT_QTY = 15;

type Props = {
  categorySlug: string;
  state: KatalogSearchState;
  filters: CatalogCategoryFilterPublicDto[];
  listingKind: CatalogListingKind | null;
  /** Every stem the shelf returned for the non-money facets; the band is applied to the quote. */
  stems: ProductListItemDto[];
  budget: BudgetRange | null;
};

/**
 * The roses shelf: the results line and the cards are two views of one quote pass, so a budget
 * band can never leave «5 роз» standing over an empty grid.
 */
export function RoseCatalog({ categorySlug, state, filters, listingKind, stems, budget }: Props) {
  // A visitor's own count is never talked over; `null` means they have not chosen yet, which is
  // when the band gets to price the shelf at a count the budget can actually be met at.
  const [pickedQty, setPickedQty] = useState<number | null>(null);
  const bandKey = budget ? `${budget.minMinor}:${budget.maxMinor ?? ''}` : '';
  const [pricedBand, setPricedBand] = useState(bandKey);
  if (pricedBand !== bandKey) {
    setPricedBand(bandKey);
    setPickedQty(null);
  }
  const qty = useMemo(
    () => pickedQty ?? bandQuantityForStems(stems, budget, DEFAULT_QTY),
    [stems, budget, pickedQty],
  );

  const quoted: QuotedStem[] = useMemo(
    () => stems.map((product) => ({ product, quote: quoteQuickBuy(product, qty) })),
    [stems, qty],
  );

  const visible = useMemo(
    () => quoted.filter(({ quote }) => quoteInBudgetRange(quote?.lineTotalMinor ?? null, budget)),
    [quoted, budget],
  );

  /** Most roses the cheapest stem can still afford under the ceiling, when the band emptied the grid. */
  const budgetHint = useMemo(() => {
    if (visible.length > 0 || budget?.maxMinor == null) return null;
    let best = 0;
    for (const { product } of quoted) {
      best = Math.max(best, maxQtyUnderBudget(product, BigInt(budget.maxMinor)));
    }
    return best > 0 ? best : null;
  }, [visible.length, budget, quoted]);

  return (
    <>
      <KatalogFiltersPanel
        categorySlug={categorySlug}
        state={state}
        total={stems.length}
        countLabel={roseCountLabel(visible.length, stems.length)}
        filters={filters}
        listingKind={listingKind}
      />

      <h2 className="sf-h2">Соберите букет из роз</h2>

      <RoseBouquetBuilder
        items={visible}
        qty={qty}
        onQty={(next) => setPickedQty(clampLineQuantity('STEM', next))}
        budgetLabel={budgetRangeLabel(budget)}
        clearBudgetHref={katalogHref(categorySlug, state, {
          minPriceMinor: undefined,
          maxPriceMinor: undefined,
        })}
        budgetHint={budgetHint}
      />
    </>
  );
}
