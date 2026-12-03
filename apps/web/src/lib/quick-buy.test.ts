import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  ProductListItemDto,
  ProductOptionGroupDto,
  ProductOptionValueDto,
} from '@bouquet-one/contracts';
import {
  availableDecorKinds,
  canQuickBuy,
  canQuickBuyBouquet,
  defaultDecorKind,
  maxQtyUnderBudget,
  productHref,
  quoteQuickBuy,
} from './quick-buy';

function value(
  id: string,
  name: string,
  surchargeMinor: string,
  extra: Partial<ProductOptionValueDto> = {},
): ProductOptionValueDto {
  return {
    id,
    groupId: 'g',
    addonId: null,
    name,
    erpSku: null,
    surchargeMinor,
    pricingMode: 'FIXED',
    tiers: [],
    chargeMode: 'PER_LINE',
    sortOrder: 0,
    active: true,
    variantSurcharges: {},
    ...extra,
  };
}

function group(
  id: string,
  name: string,
  values: ProductOptionValueDto[],
  required = false,
): ProductOptionGroupDto {
  return { id, productId: 'p', name, selection: 'SINGLE', required, sortOrder: 0, values };
}

function rose(overrides: Partial<ProductListItemDto> = {}): ProductListItemDto {
  return {
    id: 'p1',
    slug: 'roza-red',
    name: 'Роза красная',
    lifecycle: 'PUBLISHED',
    availability: 'AVAILABLE',
    version: 1,
    heightCm: null,
    productKind: 'STEM',
    compositionKind: 'MONO',
    compositionSummary: '',
    catalogCategory: null,
    family: null,
    cardSubtitle: null,
    price: null,
    promotion: null,
    defaultVariant: { id: 'v1', name: '60 см', priceMinor: '450' },
    primaryImageUrl: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
    activeVariantCount: 1,
    optionGroups: [
      group('decor', 'Оформление', [
        value('ribbon-satin', 'Лента атласная', '300'),
        value('ribbon-cheap', 'Лента простая', '200'),
        value('kraft', 'Крафт', '800'),
      ]),
    ],
    ...overrides,
  } as ProductListItemDto;
}

test('quote: per-stem × qty plus the cheapest ribbon', () => {
  const quote = quoteQuickBuy(rose(), 15, 'ribbon');
  assert.ok(quote);
  assert.equal(quote.unitMinor, 450n);
  assert.equal(quote.flowersMinor, 6750n);
  assert.deepEqual(quote.optionValueIds, ['ribbon-cheap']);
  assert.equal(quote.optionsTotalMinor, 200n);
  assert.equal(quote.lineTotalMinor, 6950n);
  assert.deepEqual(quote.decorNames, ['Лента простая']);
  assert.equal(quote.decorMissing, false);
});

test('quote: wrap and no decor', () => {
  const wrap = quoteQuickBuy(rose(), 11, 'wrap');
  assert.equal(wrap?.lineTotalMinor, 450n * 11n + 800n);
  const plain = quoteQuickBuy(rose(), 11, 'none');
  assert.equal(plain?.lineTotalMinor, 450n * 11n);
  assert.deepEqual(plain?.optionValueIds, []);
});

test('quote: missing decor is flagged, required group is auto-filled', () => {
  const product = rose({
    optionGroups: [group('base', 'Основа', [value('box', 'Коробка', '1000')], true)],
  });
  const quote = quoteQuickBuy(product, 5, 'ribbon');
  assert.equal(quote?.decorMissing, true);
  assert.deepEqual(quote?.optionValueIds, ['box']);
  assert.equal(quote?.lineTotalMinor, 450n * 5n + 1000n);
});

test('quote: stem qty is clamped to the STEM range 3…101', () => {
  assert.equal(quoteQuickBuy(rose(), 500, 'none')?.qty, 101);
  assert.equal(quoteQuickBuy(rose(), 0, 'none')?.qty, 3);
  assert.equal(quoteQuickBuy(rose(), 2, 'none')?.qty, 3);
});

test('decor kinds: ribbon is the default when offered', () => {
  const kinds = availableDecorKinds([rose()]);
  assert.deepEqual(kinds, ['ribbon', 'wrap', 'none']);
  assert.equal(defaultDecorKind(kinds), 'ribbon');
  assert.equal(defaultDecorKind(availableDecorKinds([rose({ optionGroups: [] })])), 'none');
});

test('quick-buy eligibility', () => {
  assert.equal(canQuickBuy(rose()), true);
  assert.equal(canQuickBuy(rose({ activeVariantCount: 2 })), false);
  assert.equal(canQuickBuy(rose({ availability: 'TEMPORARILY_UNAVAILABLE' })), false);
  assert.equal(canQuickBuyBouquet(rose({ requiresOptionChoice: true })), false);
});

test('budget hint finds the largest stem count under the ceiling', () => {
  // 450 × n + 200 < 5000  →  n ≤ 10
  assert.equal(maxQtyUnderBudget(rose(), 'ribbon', 5000n), 10);
  assert.equal(maxQtyUnderBudget(rose(), 'ribbon', 600n), 0);
});

test('product link carries qty and decor for STEM', () => {
  const product = rose();
  const quote = quoteQuickBuy(product, 15, 'ribbon');
  assert.equal(productHref(product, quote), '/products/roza-red?qty=15&opt=ribbon-cheap');
  assert.equal(productHref(rose({ productKind: 'BOUQUET' }), quote), '/products/roza-red');
});
