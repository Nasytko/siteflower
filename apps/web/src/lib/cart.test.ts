import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addToCart,
  CARD_DRAFT_STORAGE_KEY,
  cartLineKey,
  clearCart,
  emptyCart,
  parseCart,
  formatOrderCardMessage,
  removeFromCart,
  replaceCartLine,
  setCartQuantity,
  syncCardDraftWithCart,
  writeCardDraft,
} from './cart';

test('addToCart merges same variant', () => {
  let cart = emptyCart();
  cart = addToCart(cart, {
    productId: 'p1',
    variantId: 'v1',
    quantity: 2,
  });
  cart = addToCart(cart, {
    productId: 'p1',
    variantId: 'v1',
    quantity: 3,
  });
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0]?.quantity, 5);
});

test('addToCart keeps separate lines for different options', () => {
  let cart = emptyCart();
  cart = addToCart(cart, {
    productId: 'p1',
    variantId: 'v1',
    quantity: 1,
    optionValueIds: ['wrap'],
  });
  cart = addToCart(cart, {
    productId: 'p1',
    variantId: 'v1',
    quantity: 1,
    optionValueIds: ['ribbon'],
  });
  assert.equal(cart.items.length, 2);
});

test('addToCart merges identical option sets and sums quantity', () => {
  let cart = emptyCart();
  cart = addToCart(cart, {
    productId: 'p1',
    variantId: 'v1',
    quantity: 2,
    optionValueIds: ['wrap', 'ribbon'],
  });
  cart = addToCart(cart, {
    productId: 'p1',
    variantId: 'v1',
    quantity: 3,
    // Order of ids must not create a second line
    optionValueIds: ['ribbon', 'wrap'],
  });
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0]?.quantity, 5);
  assert.deepEqual([...(cart.items[0]?.optionValueIds ?? [])].sort(), ['ribbon', 'wrap']);
});

test('the same roses in different decoration shades stay separate lines (§ 10)', () => {
  let cart = addToCart(emptyCart(), {
    productId: 'r1',
    variantId: 'rv1',
    quantity: 5,
    productKind: 'STEM',
    optionValueIds: ['v-ribbon'],
    decorShade: { valueId: 'v-ribbon', shadeId: 'sh-cream' },
  });
  cart = addToCart(cart, {
    productId: 'r1',
    variantId: 'rv1',
    quantity: 5,
    productKind: 'STEM',
    optionValueIds: ['v-ribbon'],
    decorShade: { valueId: 'v-ribbon', shadeId: 'sh-florist' },
  });
  assert.equal(cart.items.length, 2);

  // Identical composition and shade merge instead of duplicating.
  cart = addToCart(cart, {
    productId: 'r1',
    variantId: 'rv1',
    quantity: 3,
    productKind: 'STEM',
    optionValueIds: ['v-ribbon'],
    decorShade: { valueId: 'v-ribbon', shadeId: 'sh-cream' },
  });
  assert.equal(cart.items.length, 2);
  assert.equal(cart.items[0]?.quantity, 8);
});

test('a different decoration is a different composition too', () => {
  let cart = addToCart(emptyCart(), {
    productId: 'r1',
    variantId: 'rv1',
    quantity: 5,
    productKind: 'STEM',
    optionValueIds: ['v-ribbon'],
    decorShade: { valueId: 'v-ribbon', shadeId: 'sh-cream' },
  });
  cart = addToCart(cart, {
    productId: 'r1',
    variantId: 'rv1',
    quantity: 5,
    productKind: 'STEM',
    optionValueIds: ['v-wrap'],
    decorShade: { valueId: 'v-wrap', shadeId: 'sh-cream' },
  });
  assert.equal(cart.items.length, 2);
});

test('replaceCartLine keeps the position, re-keys the line and follows its postcard', () => {
  const bouquet = {
    productId: 'r1',
    variantId: 'rv1',
    quantity: 7,
    productKind: 'STEM' as const,
    productName: 'Роза',
    optionValueIds: ['v-ribbon'],
    decorShade: { valueId: 'v-ribbon', shadeId: 'sh-cream' },
    optionsTotalMinor: '200',
  };
  let cart = addToCart(emptyCart(), bouquet);
  const key = cartLineKey(bouquet);
  cart = addToCart(cart, {
    productId: 'card',
    variantId: 'card-v',
    quantity: 1,
    productName: 'Открытка',
    inscription: true,
    attachedToKey: key,
  });

  cart = replaceCartLine(cart, key, {
    ...bouquet,
    optionValueIds: ['v-wrap'],
    decorShade: { valueId: 'v-wrap', shadeId: 'sh-florist' },
    decorName: 'Упаковка',
    shadeName: 'На выбор флориста',
    shadeHex: null,
    optionsTotalMinor: '900',
  });

  assert.equal(cart.items.length, 2);
  const edited = cart.items.find((item) => item.productId === 'r1')!;
  assert.equal(edited.quantity, 7);
  assert.deepEqual(edited.decorShade, { valueId: 'v-wrap', shadeId: 'sh-florist' });
  assert.equal(edited.shadeName, 'На выбор флориста');
  // The postcard must not be orphaned by the new key.
  assert.equal(cart.items.find((item) => item.productId === 'card')?.attachedToKey, cartLineKey(edited));
  assert.equal(removeFromCart(cart, cartLineKey(edited)).items.length, 0);
});

test('replaceCartLine folds the edit into a composition the buyer already has', () => {
  const ribbon = {
    productId: 'r1',
    variantId: 'rv1',
    quantity: 5,
    productKind: 'STEM' as const,
    optionValueIds: ['v-ribbon'],
    decorShade: { valueId: 'v-ribbon', shadeId: 'sh-cream' },
  };
  const wrap = {
    ...ribbon,
    optionValueIds: ['v-wrap'],
    decorShade: { valueId: 'v-wrap', shadeId: 'sh-cream' },
  };
  let cart = addToCart(emptyCart(), ribbon);
  cart = addToCart(cart, wrap);
  assert.equal(cart.items.length, 2);

  // Switching the wrap row back to the cream ribbon must merge, never leave two equal keys.
  cart = replaceCartLine(cart, cartLineKey(wrap), { ...wrap, ...ribbon });
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0]?.quantity, 10);
  assert.equal(cartLineKey(cart.items[0]!), cartLineKey(ribbon));
});

test('decoration display fields survive storage round-trips and junk is dropped', () => {
  const parsed = parseCart(
    JSON.stringify({
      version: 1,
      items: [
        {
          productId: 'r1',
          variantId: 'rv1',
          quantity: 5,
          productKind: 'STEM',
          decorShade: { valueId: 'v-ribbon', shadeId: 'sh-cream' },
          decorName: '  Упаковка  ',
          shadeName: 'Кремовая',
          shadeHex: '#D8C3A5',
          decorTotalMinor: '900',
        },
        {
          productId: 'r2',
          variantId: 'rv2',
          quantity: 5,
          decorName: '<script>alert(1)</script>',
          shadeHex: 'javascript:alert(1)',
          decorTotalMinor: '-5',
        },
      ],
    }),
  );
  assert.equal(parsed.items[0]?.decorName, 'Упаковка');
  assert.equal(parsed.items[0]?.shadeHex, '#d8c3a5');
  assert.equal(parsed.items[0]?.decorTotalMinor, '900');
  // A hex that is not a colour is dropped, so it can never reach an inline style.
  assert.equal(parsed.items[1]?.shadeHex, undefined);
  assert.equal(parsed.items[1]?.decorTotalMinor, undefined);
  assert.equal(parsed.items[1]?.decorName, '<script>alert(1)</script>');
});

test('quantity capped at 20', () => {
  let cart = emptyCart();
  cart = addToCart(cart, { productId: 'p1', variantId: 'v1', quantity: 15 });
  cart = addToCart(cart, { productId: 'p1', variantId: 'v1', quantity: 10 });
  assert.equal(cart.items[0]?.quantity, 20);
});

test('roses (STEM) never drop below 3 stems in the cart', () => {
  let cart = addToCart(emptyCart(), {
    productId: 'r1',
    variantId: 'rv1',
    quantity: 1,
    productKind: 'STEM',
  });
  assert.equal(cart.items[0]?.quantity, 3);
  cart = setCartQuantity(cart, cartLineKey(cart.items[0]!), 2);
  assert.equal(cart.items[0]?.quantity, 3);
  cart = setCartQuantity(cart, cartLineKey(cart.items[0]!), 0);
  assert.equal(cart.items.length, 0);
});

test('setCartQuantity removes at zero', () => {
  let cart = addToCart(emptyCart(), {
    productId: 'p1',
    variantId: 'v1',
    quantity: 1,
  });
  cart = setCartQuantity(cart, cartLineKey(cart.items[0]!), 0);
  assert.equal(cart.items.length, 0);
});

test('removeFromCart', () => {
  let cart = addToCart(emptyCart(), {
    productId: 'p1',
    variantId: 'v1',
    quantity: 1,
  });
  cart = removeFromCart(cart, cartLineKey(cart.items[0]!));
  assert.equal(cart.items.length, 0);
});

test('parseCart rejects garbage', () => {
  assert.equal(parseCart('not-json').items.length, 0);
  assert.equal(parseCart('{"version":2,"items":[]}').items.length, 0);
});

test('postcard stays with its bouquet and leaves with it', () => {
  const bouquet = { productId: 'rose', variantId: 'rose-v', quantity: 1, productName: 'Роза' };
  let cart = addToCart(emptyCart(), bouquet);
  const parentKey = cartLineKey(bouquet);
  cart = addToCart(cart, {
    productId: 'card',
    variantId: 'card-v',
    quantity: 1,
    productName: 'Открытка Мама',
    inscription: true,
    cardMessage: 'Любимой маме',
    attachedToKey: parentKey,
  });
  cart = addToCart(cart, {
    productId: 'card',
    variantId: 'card-v',
    quantity: 1,
    productName: 'Открытка Мама',
    inscription: true,
    cardMessage: 'Отдельно',
  });
  assert.equal(cart.items.length, 3);
  assert.equal(
    formatOrderCardMessage(cart.items),
    'К «Роза»: Любимой маме\nНа «Открытка Мама»: Отдельно',
  );

  cart = removeFromCart(cart, parentKey);
  assert.equal(cart.items.length, 1);
  assert.equal(cart.items[0]?.cardMessage, 'Отдельно');
});

test('clearCart and empty cart clear postcard draft; active cart keeps it', () => {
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

  writeCardDraft('С днём рождения!');
  assert.equal(memory.get(CARD_DRAFT_STORAGE_KEY), 'С днём рождения!');

  let cart = addToCart(emptyCart(), {
    productId: 'bouquet-a',
    variantId: 'v-a',
    quantity: 1,
  });
  cart = addToCart(cart, {
    productId: 'bouquet-b',
    variantId: 'v-b',
    quantity: 1,
  });
  syncCardDraftWithCart(cart);
  assert.equal(memory.get(CARD_DRAFT_STORAGE_KEY), 'С днём рождения!');

  cart = removeFromCart(cart, cartLineKey(cart.items[0]!));
  syncCardDraftWithCart(cart);
  assert.equal(memory.get(CARD_DRAFT_STORAGE_KEY), 'С днём рождения!');

  cart = removeFromCart(cart, cartLineKey(cart.items[0]!));
  syncCardDraftWithCart(cart);
  assert.equal(memory.has(CARD_DRAFT_STORAGE_KEY), false);

  writeCardDraft('Ещё раз');
  clearCart();
  assert.equal(memory.has(CARD_DRAFT_STORAGE_KEY), false);
});
