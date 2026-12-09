import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUDGET_BANDS,
  budgetBandsAreDisjoint,
  budgetRangeFromState,
  budgetRangeLabel,
  budgetRangeToQuery,
  catalogBudgetHref,
  priceInBudgetRange,
  quoteInBudgetRange,
} from './catalog-budget';
import { CATALOG_HUB_TILES } from './catalog-hub';
import { emptyKatalogSearchState } from './katalog-search-params';

test('hub exposes exactly four commercial categories', () => {
  assert.equal(CATALOG_HUB_TILES.length, 4);
  assert.deepEqual(
    CATALOG_HUB_TILES.map((tile) => tile.slug),
    ['bouquets', 'roses', 'gifts', 'otkrytki'],
  );
  assert.equal(
    CATALOG_HUB_TILES.some((tile) => tile.slug === 'stems' || tile.slug === 'compositions'),
    false,
  );
});

test('the one budget dictionary tiles the money line and deep-links to filters', () => {
  assert.equal(budgetBandsAreDisjoint(), true);
  assert.equal(BUDGET_BANDS.length, 4);
  assert.equal(catalogBudgetHref('bouquets', 'lt100'), '/catalog/bouquets?max=9999');
  assert.equal(catalogBudgetHref('bouquets', '100-150'), '/catalog/bouquets?min=10000&max=14999');
  assert.equal(catalogBudgetHref('bouquets', '150-250'), '/catalog/bouquets?min=15000&max=24999');
  assert.equal(catalogBudgetHref('bouquets', 'gte250'), '/catalog/bouquets?min=25000');
});

/**
 * The chip, the URL and the client-side filter must be three spellings of one number, which is
 * exactly what broke when the storefront kept three band lists.
 */
test('every band round-trips through ?min/?max into the same money range', () => {
  for (const band of BUDGET_BANDS) {
    const range = { minMinor: band.minMinor, maxMinor: band.maxMinor };
    const state = { ...emptyKatalogSearchState(), ...budgetRangeToQuery(range) };
    assert.deepEqual(budgetRangeFromState(state), range);
    assert.equal(budgetRangeLabel(budgetRangeFromState(state)), band.label);
  }
});

test('the ceiling is exclusive and a plain URL carries no budget', () => {
  const under100 = budgetRangeFromState({ ...emptyKatalogSearchState(), maxPriceMinor: '9999' });
  assert.equal(priceInBudgetRange(9999n, under100), true);
  assert.equal(priceInBudgetRange(10000n, under100), false);
  assert.equal(priceInBudgetRange(10000n, null), true);
  assert.equal(budgetRangeFromState(emptyKatalogSearchState()), null);
  assert.equal(
    budgetRangeFromState({ ...emptyKatalogSearchState(), minPriceMinor: '1e9;--' }),
    null,
  );
  assert.equal(budgetRangeLabel(null), null);
});

/**
 * A rose card is judged by the total the builder quotes for it, so a stem priced at 600 minor is
 * out of «До 100 BYN» at 15 роз — the disagreement that used to empty the shelf silently.
 */
test('a quoted stem is measured by its bouquet total', () => {
  const under100 = budgetRangeFromState({ ...emptyKatalogSearchState(), maxPriceMinor: '9999' });
  const over100 = budgetRangeFromState({ ...emptyKatalogSearchState(), minPriceMinor: '25000' });
  assert.equal(quoteInBudgetRange(9000n, under100), true);
  assert.equal(quoteInBudgetRange(9000n * 15n, under100), false);
  assert.equal(quoteInBudgetRange(30000n, over100), true);
  // An unpriced stem is not invented into the budget; it only shows on an unfiltered shelf.
  assert.equal(quoteInBudgetRange(null, under100), false);
  assert.equal(quoteInBudgetRange(null, null), true);
});
