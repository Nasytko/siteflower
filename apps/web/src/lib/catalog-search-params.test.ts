import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bouquetCountLabel,
  catalogCountLabel,
  parseSlugListParam,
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
