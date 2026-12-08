import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  ProductListItemDto,
  ProductOptionGroupDto,
  ProductOptionValueDto,
} from '@bouquet-one/contracts';
import {
  addQuoteToCart,
  availableDecorKinds,
  buildQuotedLine,
  canQuickBuy,
  canQuickBuyBouquet,
  defaultDecorKind,
  maxQtyUnderBudget,
  productHref,
  quoteQuickBuy,
  updateQuotedLine,
} from './quick-buy';
import { cartLineKey, readCart } from './cart';
import { roseDecorOptions } from './rose-decoration';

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

test('quote: wrap costs the wrap once, never the ribbon on top', () => {
  const wrap = quoteQuickBuy(rose(), 11, 'wrap');
  assert.equal(wrap?.lineTotalMinor, 450n * 11n + 800n);
  assert.deepEqual(wrap?.optionValueIds, ['kraft']);
  // § 2/§ 4: there is no decoration-free rose quote — omitting the kind falls back to the ribbon.
  const implicit = quoteQuickBuy(rose(), 11);
  assert.equal(implicit?.lineTotalMinor, 450n * 11n + 200n);
  assert.deepEqual(implicit?.optionValueIds, ['ribbon-cheap']);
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

test('quote: a non-rose product is never flagged as missing a decoration', () => {
  const bouquet = rose({
    productKind: 'BOUQUET',
    optionGroups: [group('base', 'Основа', [value('box', 'Коробка', '1000')], true)],
  });
  const quote = quoteQuickBuy(bouquet, 1);
  assert.equal(quote?.decorMissing, false);
  assert.equal(quote?.decorOption, null);
});

test('quote: stem qty is clamped to the STEM range 3…101', () => {
  assert.equal(quoteQuickBuy(rose(), 500, 'ribbon')?.qty, 101);
  assert.equal(quoteQuickBuy(rose(), 0, 'ribbon')?.qty, 3);
  assert.equal(quoteQuickBuy(rose(), 2, 'ribbon')?.qty, 3);
});

test('decor kinds: exactly two, ribbon first and always the default', () => {
  const kinds = availableDecorKinds([rose()]);
  assert.deepEqual(kinds, ['ribbon', 'wrap']);
  assert.equal(defaultDecorKind(kinds), 'ribbon');
  // A catalogue that is not linked to the decoration directory yet still shows the ribbon chip.
  assert.deepEqual(availableDecorKinds([rose({ optionGroups: [] })]), ['ribbon']);
  assert.equal(defaultDecorKind(availableDecorKinds([rose({ optionGroups: [] })])), 'ribbon');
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

function cartStorage() {
  const memory = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value);
    },
    removeItem: (key: string) => {
      memory.delete(key);
    },
  };
  // @ts-expect-error test shim
  globalThis.window = { localStorage };
  return memory;
}

function decoratedRose(): ProductListItemDto {
  return rose({
    optionGroups: [
      group('decor', 'Оформление', [
        value('ribbon', 'Лента атласная', '300', {
          shades: [
            {
              id: 'florist',
              name: 'На выбор флориста',
              hex: null,
              system: true,
              active: true,
              sortOrder: 0,
            },
            {
              id: 'cream',
              name: 'Кремовая',
              hex: '#f2ede4',
              system: false,
              active: true,
              sortOrder: 1,
            },
          ],
        }),
        value('kraft', 'Крафт', '800'),
      ]),
    ],
  });
}

test('buildQuotedLine: the decoration it prices is the one written into the line', () => {
  const product = rose();
  const quote = quoteQuickBuy(product, 15, 'ribbon');
  assert.ok(quote);
  const wrap = roseDecorOptions(product.optionGroups ?? [], quote.variantId, quote.flowersMinor)
    .wrap;
  assert.ok(wrap);

  const line = buildQuotedLine(product, quote, { kind: 'wrap', option: wrap, shade: null });
  assert.equal(line.decorShade, undefined);
  assert.deepEqual(line.optionValueIds, ['kraft']);
  // 450 × 15 flowers stay out of optionsTotalMinor; only the once-per-bouquet decoration (800).
  assert.equal(line.optionsTotalMinor, '800');
  assert.equal(line.decorTotalMinor, '800');
  assert.equal(line.decorName, 'Упаковка');
});

test('updateQuotedLine: switching kind rewrites the added line instead of adding another', () => {
  cartStorage();
  const product = rose();
  const quote = quoteQuickBuy(product, 5, 'ribbon');
  assert.ok(quote);
  const added = addQuoteToCart(product, quote);
  const ribbonKey = cartLineKey(added);

  const wrap = roseDecorOptions(product.optionGroups ?? [], quote.variantId, quote.flowersMinor)
    .wrap;
  assert.ok(wrap);
  const moved = updateQuotedLine(product, quote, ribbonKey, { kind: 'wrap', option: wrap, shade: null });

  const cart = readCart();
  assert.equal(cart.items.length, 1);
  assert.equal(cartLineKey(cart.items[0]!), cartLineKey(moved));
  assert.notEqual(cartLineKey(moved), ribbonKey);
  assert.equal(BigInt(cart.items[0]!.optionsTotalMinor ?? '0'), 800n);
});

test('updateQuotedLine: a shade another composition already uses merges into it', () => {
  cartStorage();
  const product = decoratedRose();
  const quote = quoteQuickBuy(product, 4);
  assert.ok(quote);
  const ribbon = roseDecorOptions(product.optionGroups ?? [], quote.variantId, quote.flowersMinor)
    .ribbon;
  assert.ok(ribbon);
  const cream = ribbon.shades.find((row) => row.id === 'cream');
  assert.ok(cream);

  const florist = addQuoteToCart(product, quote);
  assert.equal(florist.decorShade?.shadeId, 'florist');
  addQuoteToCart(product, quote, { kind: 'ribbon', option: ribbon, shade: cream });
  assert.equal(readCart().items.length, 2);

  updateQuotedLine(product, quote, cartLineKey(florist), {
    kind: 'ribbon',
    option: ribbon,
    shade: cream,
  });

  const cart = readCart();
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0]!.quantity, 8);
  assert.equal(cart.items[0]!.decorShade?.shadeId, 'cream');
});
