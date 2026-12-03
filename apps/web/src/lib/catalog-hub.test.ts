import assert from 'node:assert/strict';
import test from 'node:test';
import {
  catalogBudgetBandsAreDisjoint,
  catalogBudgetHref,
  CATALOG_BUDGET_BANDS,
} from './catalog-budget';
import { CATALOG_HUB_TILES } from './catalog-hub';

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

test('landing budget bands are adjacent without overlap and deep-link to filters', () => {
  assert.equal(catalogBudgetBandsAreDisjoint(), true);
  assert.equal(CATALOG_BUDGET_BANDS.length, 4);
  assert.equal(catalogBudgetHref('bouquets', 'lt100'), '/catalog/bouquets?max=9999');
  assert.equal(catalogBudgetHref('bouquets', '100-150'), '/catalog/bouquets?min=10000&max=14999');
  assert.equal(catalogBudgetHref('bouquets', '150-250'), '/catalog/bouquets?min=15000&max=24999');
  assert.equal(catalogBudgetHref('bouquets', 'gte250'), '/catalog/bouquets?min=25000');
});
