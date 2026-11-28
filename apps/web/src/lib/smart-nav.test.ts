import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSmartPrimaryNav,
  shortShopAddress,
  yandexMapsHref,
} from './smart-nav';

test('shortShopAddress drops postal and city suffix', () => {
  assert.equal(
    shortShopAddress('пр-т Янки Купалы, 67А, г. Гродно, 230000'),
    'пр-т Янки Купалы, 67А',
  );
});

test('yandexMapsHref encodes address', () => {
  const href = yandexMapsHref('пр-т Янки Купалы, 67А');
  assert.match(href, /^https:\/\/yandex\.by\/maps\/\?text=/);
  assert.match(href, /%D0%9A%D1%83%D0%BF%D0%B0%D0%BB%D1%8B/);
});

test('buildSmartPrimaryNav is a flat accent-first menu without dropdowns', () => {
  const nav = buildSmartPrimaryNav();
  assert.deepEqual(
    nav.map((item) => item.label),
    ['Акции', 'Зимняя коллекция', 'Розы', 'Букеты', 'Подарки', 'Открытки'],
  );
  assert.equal(nav[0]?.accent, true);
  assert.equal(nav[0]?.href, '/akcii');
  assert.equal(nav.find((item) => item.id === 'winter')?.href, '/zimnyaya-kollekciya');
  assert.equal(nav.find((item) => item.id === 'winter')?.winter, true);
  assert.equal(nav.find((item) => item.id === 'rozy')?.href, '/catalog/roses');
  assert.equal(nav.find((item) => item.id === 'otkrytki')?.href, '/catalog/otkrytki');
  for (const item of nav) {
    assert.equal(item.children, undefined);
    assert.equal(item.groups, undefined);
  }
});

test('buildSmartPrimaryNav hides Акции when there are no live promotions', () => {
  const nav = buildSmartPrimaryNav({ hasPromotions: false });
  assert.equal(
    nav.some((item) => item.id === 'akcii' || item.href === '/akcii'),
    false,
  );
  assert.deepEqual(
    nav.map((item) => item.label),
    ['Зимняя коллекция', 'Розы', 'Букеты', 'Подарки', 'Открытки'],
  );
});
