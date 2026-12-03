import assert from 'node:assert/strict';
import test from 'node:test';
import type { ProductListItemDto } from '@bouquet-one/contracts';
import {
  HOME_FAQ,
  HOME_PERKS,
  pickHomeBouquets,
  pickHomeRoses,
  stemLengthLabel,
} from './home-content';

function product(
  id: string,
  overrides: Partial<ProductListItemDto> & { price?: string } = {},
): ProductListItemDto {
  const { price = '500', ...rest } = overrides;
  return {
    id,
    slug: id,
    name: id,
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
    defaultVariant: { id: `${id}-v`, name: 'Стандарт', priceMinor: price },
    primaryImageUrl: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...rest,
  } as ProductListItemDto;
}

test('roses: cheapest stem first, orderable STEM only, no duplicates, max 5', () => {
  const picked = pickHomeRoses([
    product('a', { price: '650' }),
    product('b', { price: '350' }),
    product('b', { price: '350' }),
    product('c', { price: '450' }),
    product('gone', { price: '100', availability: 'TEMPORARILY_UNAVAILABLE' }),
    product('noprice', { defaultVariant: null }),
    product('bouquet', { price: '200', productKind: 'BOUQUET' }),
    product('d', { price: '1200' }),
    product('e', { price: '900' }),
    product('f', { price: '2000' }),
  ]);
  assert.deepEqual(
    picked.map((p) => p.id),
    ['b', 'c', 'a', 'e', 'd'],
  );
});

test('roses: equal price falls back to name, not random', () => {
  const picked = pickHomeRoses([
    product('z', { name: 'Яна', price: '400' }),
    product('y', { name: 'Аваланж', price: '400' }),
  ]);
  assert.deepEqual(
    picked.map((p) => p.id),
    ['y', 'z'],
  );
});

test('bouquets: keep API order, orderable BOUQUET only, max 6', () => {
  const items = ['1', '2', '3', '4', '5', '6', '7'].map((id) =>
    product(id, { productKind: 'BOUQUET' }),
  );
  items.splice(1, 0, product('stem', { productKind: 'STEM' }));
  items.splice(2, 0, product('off', { productKind: 'BOUQUET', availability: 'TEMPORARILY_UNAVAILABLE' }));
  assert.deepEqual(
    pickHomeBouquets(items).map((p) => p.id),
    ['1', '2', '3', '4', '5', '6'],
  );
});

test('benefits strip highlights free delivery, photo and payment', () => {
  assert.equal(HOME_PERKS.length, 3);
  assert.deepEqual(
    HOME_PERKS.map((item) => item.id),
    ['delivery', 'photo', 'payment'],
  );
  assert.match(HOME_PERKS[0]!.title, /бесплатн/i);
  for (const item of HOME_FAQ) {
    assert.ok(item.question.endsWith('?'));
    assert.ok(item.answer.length > 20);
  }
  assert.ok(HOME_FAQ.some((item) => item.answer.includes('от 3 штук')));
});

test('stemLengthLabel skips values already present in the product name', () => {
  assert.equal(stemLengthLabel('Роза «Мондиаль», 50 см', 50), null);
  assert.equal(stemLengthLabel('Кустовая Роза Жизель 60 см', 60), null);
  assert.equal(stemLengthLabel('Роза «Мондиаль»', 50), '50 см');
  assert.equal(stemLengthLabel('Роза', null), null);
});
