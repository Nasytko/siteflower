import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildProductAvailabilityPatchBody,
  buildProductListQueryParams,
  buildProductPromotionBody,
} from './admin-catalog-contract';
import { adminEndpoints, withQuery } from './admin-endpoints';

test('product editor path matches Nest atomic save controller', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(adminEndpoints.productEditor(id), `/api/v1/admin/catalog/products/${id}/editor`);
});

test('product duplicate path matches Nest controller', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(
    adminEndpoints.productDuplicate(id),
    `/api/v1/admin/catalog/products/${id}/duplicate`,
  );
});

test('quick availability reuses product PATCH with OCC body', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.equal(adminEndpoints.product(id), `/api/v1/admin/catalog/products/${id}`);
  const body = buildProductAvailabilityPatchBody(4, 'TEMPORARILY_UNAVAILABLE');
  assert.deepEqual(body, { expectedVersion: 4, availability: 'TEMPORARILY_UNAVAILABLE' });
  assert.equal(Object.keys(body).sort().join(','), 'availability,expectedVersion');
});

test('product list query uses search and promotionalOnly', () => {
  const params = buildProductListQueryParams({
    search: 'розы',
    promotionalOnly: true,
    page: 2,
    pageSize: 25,
  });
  assert.equal(params.search, 'розы');
  assert.equal(params.promotionalOnly, true);
  assert.equal('q' in params && params.q !== undefined, false);
  assert.equal(params.promotion, undefined);

  const url = withQuery(adminEndpoints.products, params);
  assert.match(url, /search=/);
  assert.match(url, /promotionalOnly=true/);
  assert.doesNotMatch(url, /[?&]q=/);
  assert.doesNotMatch(url, /[?&]promotion=/);
  assert.doesNotMatch(url, /bestsellerGroupIds=/);
});

test('product list query includes productKind / compositionKind / flowerTypeId', () => {
  const params = buildProductListQueryParams({
    productKind: 'STEM',
    compositionKind: 'MONO',
    flowerTypeId: '11111111-1111-4111-8111-111111111111',
    catalogCategoryId: '22222222-2222-4222-8222-222222222222',
  });
  assert.equal(params.productKind, 'STEM');
  assert.equal(params.compositionKind, 'MONO');
  assert.equal(params.flowerTypeId, '11111111-1111-4111-8111-111111111111');
  assert.equal(params.catalogCategoryId, '22222222-2222-4222-8222-222222222222');

  const url = withQuery(adminEndpoints.products, params);
  assert.match(url, /productKind=STEM/);
  assert.match(url, /compositionKind=MONO/);
  assert.match(url, /flowerTypeId=/);
});

test('product list query omits empty productKind and compositionKind', () => {
  const params = buildProductListQueryParams({
    productKind: '',
    compositionKind: '',
    search: 'тест',
  });
  assert.equal(params.productKind, undefined);
  assert.equal(params.compositionKind, undefined);
});

test('product list query omits promotionalOnly unless true', () => {
  const params = buildProductListQueryParams({ promotionalOnly: false, search: '' });
  assert.equal(params.promotionalOnly, undefined);
  const url = withQuery(adminEndpoints.products, params);
  assert.doesNotMatch(url, /promotionalOnly=/);
});

test('withQuery joins string arrays for Nest toStringList', () => {
  const url = withQuery('/api/v1/admin/catalog/products', {
    flowerTypeId: ['aaa', 'bbb'],
  });
  assert.equal(url, '/api/v1/admin/catalog/products?flowerTypeId=aaa%2Cbbb');
});

test('promotion body uses product version and percent fields', () => {
  const body = buildProductPromotionBody({
    expectedVersion: 4,
    enabled: true,
    type: 'PERCENT',
    percentOff: 15,
    startsAt: null,
    endsAt: '2026-12-31T21:00:00.000Z',
  });
  assert.equal(body.expectedVersion, 4);
  assert.equal(body.type, 'PERCENT');
  assert.equal(body.percentOff, 15);
  assert.equal(body.startsAt, null);
  assert.equal(body.endsAt, '2026-12-31T21:00:00.000Z');
  assert.equal('variantSalePrices' in body, false);
});

test('product editor save posts variant ids and omits promotions and collections', () => {
  const file = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '../components/admin/product-editor.tsx',
  );
  const source = readFileSync(file, 'utf8');
  const start = source.indexOf('async function onSave');
  const end = source.indexOf('resync(current)', start);
  assert.ok(start > 0 && end > start);
  const body = source.slice(start, end);
  assert.match(body, /variant\.id/);
  assert.equal(body.includes('groupIds'), false);
  assert.equal(body.includes('promotion:'), false);
  assert.equal(body.includes('salePriceMinor'), false);
});