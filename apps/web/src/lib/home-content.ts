/**
 * Homepage copy and product picks. Every statement here mirrors /dostavka,
 * storefront settings or checkout rules — no marketing claims without a source.
 */
import { MIN_STEM_LINE_QUANTITY, type ProductListItemDto } from '@bouquet-one/contracts';

export const HOME_ROSES_LIMIT = 5;
export const HOME_BOUQUETS_LIMIT = 6;

export type HomePerkId = 'delivery' | 'photo' | 'payment';

/** Compact benefits under the hero — only verified storefront terms. */
export const HOME_PERKS: ReadonlyArray<{ id: HomePerkId; title: string; text: string }> = [
  { id: 'delivery', title: 'Бесплатная доставка', text: 'По Гродно' },
  { id: 'photo', title: 'Фото перед отправкой', text: 'Пришлём по запросу' },
  { id: 'payment', title: 'Оплата', text: 'Наличными или ЕРИП' },
];

/** Stem length for rose cards — omit when the name already contains it. */
export function stemLengthLabel(
  name: string,
  stemLengthCm: number | null | undefined,
): string | null {
  if (stemLengthCm == null) return null;
  const label = `${stemLengthCm} см`;
  const lower = name.toLowerCase();
  if (lower.includes(label) || lower.includes(String(stemLengthCm))) return null;
  return label;
}

export const HOME_FAQ: ReadonlyArray<{ question: string; answer: string }> = [
  {
    question: 'Как оформить заказ?',
    answer:
      'Выберите букет и оставьте заявку на сайте — это можно сделать круглосуточно. Менеджер перезвонит с 9:00 до 21:00, уточнит наличие цветов, адрес и время доставки.',
  },
  {
    question: 'Сколько стоит доставка?',
    answer:
      'По Гродно — бесплатно. В ближайшие города — по согласованию: стоимость и срок зависят от адреса, мы сообщим их до подтверждения заказа.',
  },
  {
    question: 'Как быстро вы доставите букет?',
    answer:
      'Доставляем ежедневно с 9:00 до 21:00. Ближайшая доставка — от 1 часа после подтверждения заказа.',
  },
  {
    question: 'Как оплатить заказ?',
    answer:
      'Наличными при получении или через ЕРИП. Способ оплаты согласуем с вами при подтверждении заказа.',
  },
  {
    question: 'Сколько роз можно заказать?',
    answer: `Розы продаются поштучно — от ${MIN_STEM_LINE_QUANTITY} штук в одном букете. Цена указана за одну ветку, итог считается сразу при выборе количества.`,
  },
  {
    question: 'Можно увидеть букет до отправки?',
    answer: 'Да, по запросу пришлём фото собранного букета перед отправкой.',
  },
  {
    question: 'Можно ли заказать цветы другому человеку?',
    answer:
      'Да. При оформлении укажите, что букет для другого человека, и оставьте имя и телефон получателя. Если контактов нет, вручение согласуем с вами.',
  },
];

function isOrderable(product: ProductListItemDto): boolean {
  return (
    (product.availability === 'AVAILABLE' || product.availability === 'PREORDER') &&
    product.defaultVariant != null
  );
}

function unitMinor(product: ProductListItemDto): bigint {
  try {
    return BigInt(product.defaultVariant?.priceMinor ?? '0');
  } catch {
    return 0n;
  }
}

function uniqueById(products: ProductListItemDto[]): ProductListItemDto[] {
  const seen = new Set<string>();
  return products.filter((product) => {
    if (seen.has(product.id)) return false;
    seen.add(product.id);
    return true;
  });
}

/** Roses: orderable STEM products, cheapest stem first, no duplicates. */
export function pickHomeRoses(
  products: ProductListItemDto[],
  limit = HOME_ROSES_LIMIT,
): ProductListItemDto[] {
  return uniqueById(products.filter((p) => p.productKind === 'STEM' && isOrderable(p)))
    .sort((a, b) => {
      const diff = unitMinor(a) - unitMinor(b);
      if (diff !== 0n) return diff < 0n ? -1 : 1;
      return a.name.localeCompare(b.name, 'ru');
    })
    .slice(0, limit);
}

/**
 * Bouquets: orderable BOUQUET products in the order the API returned them
 * (newest first — there is no reliable sales-based popularity yet).
 */
export function pickHomeBouquets(
  products: ProductListItemDto[],
  limit = HOME_BOUQUETS_LIMIT,
): ProductListItemDto[] {
  return uniqueById(
    products.filter((p) => p.productKind === 'BOUQUET' && isOrderable(p)),
  ).slice(0, limit);
}
