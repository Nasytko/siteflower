/**
 * Shared catalog URL helpers (sort options, slug lists, count labels).
 * Category PLP state lives in katalog-search-params.ts.
 */

import type { ProductSort } from '@bouquet-one/contracts';

export const DEFAULT_PRODUCT_SORT: ProductSort = 'recommended';

const LIST_MAX = 16;

/** Accept `a,b` or repeated `?flower=a&flower=b`. */
export function parseSlugListParam(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  const raw = Array.isArray(value) ? value.join(',') : value;
  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part.length <= 120);
  return [...new Set(parts)].slice(0, LIST_MAX);
}

export function joinSlugList(slugs: string[] | undefined): string | undefined {
  if (!slugs || slugs.length === 0) return undefined;
  return slugs.join(',');
}

export function toggleSlug(list: string[], slug: string): string[] {
  return list.includes(slug) ? list.filter((item) => item !== slug) : [...list, slug];
}

export const SORT_OPTIONS: Array<{ value: ProductSort; label: string }> = [
  { value: 'recommended', label: 'Рекомендуемые' },
  { value: 'price_asc', label: 'Сначала дешевле' },
  { value: 'price_desc', label: 'Сначала дороже' },
  { value: 'newest', label: 'Новинки' },
];

/** Russian plural helper: 1 X, 2–4 Xа, 5+ Xов (and 11–14 Xов). */
function ruCountLabel(total: number, one: string, few: string, many: string): string {
  const mod100 = total % 100;
  const mod10 = total % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${total} ${many}`;
  if (mod10 === 1) return `${total} ${one}`;
  if (mod10 >= 2 && mod10 <= 4) return `${total} ${few}`;
  return `${total} ${many}`;
}

/** "12 букетов" — for bouquet hubs. */
export function bouquetCountLabel(total: number): string {
  return ruCountLabel(total, 'букет', 'букета', 'букетов');
}

const roseNoun = (n: number) => ruCountLabel(n, 'роза', 'розы', 'роз');
// «из 21 розы», «из 2 роз» — the band line puts the second number under «из», which governs the
// genitive; the nominative table above would print «из 21 роза» there.
const roseGenitive = (n: number) => ruCountLabel(n, 'розы', 'роз', 'роз');

/**
 * "5 роз" — the stem shelf counts roses, not «товары». A money band hides stems the quote cannot
 * afford, so the line says "2 розы из 5 роз" instead of naming one set by two numbers.
 */
export function roseCountLabel(shown: number, returned: number = shown): string {
  const label = roseNoun(shown);
  return returned === shown ? label : `${label} из ${roseGenitive(returned)}`;
}

/**
 * Catalog count label by listing kind — never say «букета» on Цветы/Подарки.
 * FLOWERS → товара/ов; BOUQUETS → букет/а/ов; default → товар/а/ов.
 */
export function catalogCountLabel(total: number, listingKind?: string | null): string {
  switch (listingKind) {
    case 'BOUQUETS':
      return bouquetCountLabel(total);
    case 'COMPOSITIONS':
      return ruCountLabel(total, 'композиция', 'композиции', 'композиций');
    case 'FLOWERS':
    case 'GIFTS':
    default:
      return ruCountLabel(total, 'товар', 'товара', 'товаров');
  }
}
