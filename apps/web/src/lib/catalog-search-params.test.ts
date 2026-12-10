import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bouquetCountLabel,
  catalogCountLabel,
  parseSlugListParam,
  roseCountLabel,
  toggleSlug,
} from './catalog-search-params';

test('parseSlugListParam de-duplicates and accepts repeated params', () => {
  assert.deepEqual(parseSlugListParam('rozy, rozy ,piony'), ['rozy', 'piony']);
  assert.deepEqual(parseSlugListParam(['rozy', 'piony']), ['rozy', 'piony']);
  assert.deepEqual(parseSlugListParam(undefined), []);
});

test('toggleSlug adds and removes', () => {
  assert.deepEqual(toggleSlug(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(toggleSlug(['a', 'b'], 'a'), ['b']);
});

test('bouquetCountLabel agrees with Russian plurals', () => {
  assert.equal(bouquetCountLabel(1), '1 букет');
  assert.equal(bouquetCountLabel(3), '3 букета');
  assert.equal(bouquetCountLabel(11), '11 букетов');
  assert.equal(bouquetCountLabel(21), '21 букет');
  assert.equal(bouquetCountLabel(0), '0 букетов');
});

test('catalogCountLabel follows listingKind', () => {
  assert.equal(catalogCountLabel(2, 'FLOWERS'), '2 товара');
  assert.equal(catalogCountLabel(1, 'FLOWERS'), '1 товар');
  assert.equal(catalogCountLabel(5, 'GIFTS'), '5 товаров');
  assert.equal(catalogCountLabel(2, 'BOUQUETS'), '2 букета');
  assert.equal(catalogCountLabel(3, 'COMPOSITIONS'), '3 композиции');
  assert.equal(catalogCountLabel(2, null), '2 товара');
});

/** The stem shelf must name the cards it renders, not the rows the catalog happens to hold. */
test('roseCountLabel counts shown roses against the shelf', () => {
  assert.equal(roseCountLabel(5), '5 роз');
  assert.equal(roseCountLabel(5, 5), '5 роз');
  assert.equal(roseCountLabel(1, 5), '1 роза из 5 роз');
  assert.equal(roseCountLabel(2, 5), '2 розы из 5 роз');
  assert.equal(roseCountLabel(0, 5), '0 роз из 5 роз');
  assert.equal(roseCountLabel(0), '0 роз');
  // The second number sits under «из»: «2 розы из 21 розы», never «из 21 роза».
  assert.equal(roseCountLabel(2, 21), '2 розы из 21 розы');
  assert.equal(roseCountLabel(1, 2), '1 роза из 2 роз');
});
