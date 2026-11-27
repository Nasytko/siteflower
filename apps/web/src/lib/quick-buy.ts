import {
  maxLineQuantity,
  type ProductListItemDto,
  type ProductOptionGroupDto,
  type ProductOptionValueDto,
} from '@bouquet-one/contracts';
import { addToCart, readCart, writeCart, type CartLine } from './cart';
import { estimateOptionsTotalMinor, resolveOptionSurchargeMinor } from './product-options';

/** Shelf-level decor choice; each product resolves it to its own option value. */
export type DecorKind = 'ribbon' | 'wrap' | 'none';

const RIBBON_RE = /лент/i;
const WRAP_RE = /упаков|плен|плён|крафт|бумаг|фетр|корейск|сетк|wrap/i;

export const DECOR_LABELS: Record<DecorKind, string> = {
  ribbon: 'Лента',
  wrap: 'Упаковка',
  none: 'Без оформления',
};

function valueDecorKind(
  group: ProductOptionGroupDto,
  value: ProductOptionValueDto,
): Exclude<DecorKind, 'none'> | null {
  if (RIBBON_RE.test(value.name)) return 'ribbon';
  if (WRAP_RE.test(value.name)) return 'wrap';
  if (RIBBON_RE.test(group.name)) return 'ribbon';
  if (WRAP_RE.test(group.name)) return 'wrap';
  return null;
}

/** Decor chips worth showing: only kinds at least one product can actually deliver. */
export function availableDecorKinds(products: ProductListItemDto[]): DecorKind[] {
  const found = new Set<DecorKind>();
  for (const product of products) {
    for (const group of product.optionGroups ?? []) {
      for (const value of group.values) {
        if (!value.active) continue;
        const kind = valueDecorKind(group, value);
        if (kind) found.add(kind);
      }
    }
  }
  const kinds: DecorKind[] = [];
  if (found.has('ribbon')) kinds.push('ribbon');
  if (found.has('wrap')) kinds.push('wrap');
  kinds.push('none');
  return kinds;
}

export function defaultDecorKind(kinds: DecorKind[]): DecorKind {
  return kinds.includes('ribbon') ? 'ribbon' : 'none';
}

export type QuickQuote = {
  variantId: string;
  variantName: string;
  qty: number;
  unitMinor: bigint;
  /** unit × qty, before decor. */
  flowersMinor: bigint;
  optionValueIds: string[];
  optionsTotalMinor: bigint;
  lineTotalMinor: bigint;
  /** Names of the add-ons included in the total. */
  decorNames: string[];
  /** Shelf asked for decor this product does not offer. */
  decorMissing: boolean;
};

function cheapestValue(
  candidates: Array<{ group: ProductOptionGroupDto; value: ProductOptionValueDto }>,
  variantId: string,
  baseLineMinor: bigint,
) {
  let best: (typeof candidates)[number] | null = null;
  let bestPrice = 0n;
  for (const row of candidates) {
    const price = resolveOptionSurchargeMinor(row.value, variantId, baseLineMinor);
    if (!best || price < bestPrice) {
      best = row;
      bestPrice = price;
    }
  }
  return best;
}

/**
 * Display quote for one shelf card. Mirrors the PDP estimate; the server
 * re-prices at checkout, so this never becomes commercial truth.
 */
export function quoteQuickBuy(
  product: ProductListItemDto,
  qty: number,
  decor: DecorKind,
): QuickQuote | null {
  const variant = product.defaultVariant;
  if (!variant) return null;
  let unitMinor: bigint;
  try {
    unitMinor = BigInt(variant.priceMinor);
  } catch {
    return null;
  }
  const safeQty = Math.min(maxLineQuantity(product.productKind), Math.max(1, Math.trunc(qty)));
  const groups = (product.optionGroups ?? []).filter((group) =>
    group.values.some((value) => value.active),
  );
  const flowersMinor = unitMinor * BigInt(safeQty);
  const selectedByGroup: Record<string, string[]> = {};

  let decorMissing = false;
  if (decor !== 'none') {
    const candidates = groups.flatMap((group) =>
      group.values
        .filter((value) => value.active && valueDecorKind(group, value) === decor)
        .map((value) => ({ group, value })),
    );
    const pick = cheapestValue(candidates, variant.id, flowersMinor);
    if (pick) selectedByGroup[pick.group.id] = [pick.value.id];
    else decorMissing = true;
  }

  // Required groups must carry a value or checkout rejects the line.
  for (const group of groups) {
    if (!group.required || (selectedByGroup[group.id]?.length ?? 0) > 0) continue;
    const pick = cheapestValue(
      group.values.filter((value) => value.active).map((value) => ({ group, value })),
      variant.id,
      flowersMinor,
    );
    if (pick) selectedByGroup[group.id] = [pick.value.id];
  }

  const estimate = estimateOptionsTotalMinor({
    groups,
    variantId: variant.id,
    selectedByGroup,
    quantity: safeQty,
    baseUnitPriceMinor: variant.priceMinor,
  });
  const chosen = new Set(estimate.optionValueIds);
  const decorNames = groups.flatMap((group) =>
    group.values.filter((value) => chosen.has(value.id)).map((value) => value.name),
  );

  return {
    variantId: variant.id,
    variantName: variant.name,
    qty: safeQty,
    unitMinor,
    flowersMinor,
    optionValueIds: estimate.optionValueIds,
    optionsTotalMinor: BigInt(estimate.optionsTotalMinor),
    lineTotalMinor: BigInt(estimate.lineTotalMinor),
    decorNames,
    decorMissing,
  };
}

/** One click from a card is safe only when nothing is left to choose on the PDP. */
export function canQuickBuy(product: ProductListItemDto): boolean {
  return (
    (product.availability === 'AVAILABLE' || product.availability === 'PREORDER') &&
    product.defaultVariant != null &&
    (product.activeVariantCount ?? 1) <= 1
  );
}

/** Bouquets: required add-ons mean the buyer should choose on the product page. */
export function canQuickBuyBouquet(product: ProductListItemDto): boolean {
  return canQuickBuy(product) && product.requiresOptionChoice !== true;
}

export function productHref(product: ProductListItemDto, quote?: QuickQuote | null): string {
  const base = `/products/${product.slug}`;
  if (!quote || product.productKind !== 'STEM') return base;
  const params = new URLSearchParams({ qty: String(quote.qty) });
  for (const id of quote.optionValueIds) params.append('opt', id);
  return `${base}?${params.toString()}`;
}

export function addQuoteToCart(product: ProductListItemDto, quote: QuickQuote): CartLine {
  const line: CartLine = {
    productId: product.id,
    variantId: quote.variantId,
    quantity: quote.qty,
    productKind: product.productKind,
    optionValueIds: quote.optionValueIds.length ? quote.optionValueIds : undefined,
    productName: product.name?.trim() || 'Без названия',
    productSlug: product.slug,
    variantName: quote.variantName,
    unitPriceMinor: quote.unitMinor.toString(),
    optionsTotalMinor: quote.optionsTotalMinor.toString(),
    primaryImageUrl: product.primaryImageUrl,
  };
  writeCart(addToCart(readCart(), line));
  return line;
}

/**
 * Largest stem count whose total (with decor) stays under a budget ceiling.
 * Powers the «в этот бюджет помещается N роз» hint.
 */
export function maxQtyUnderBudget(
  product: ProductListItemDto,
  decor: DecorKind,
  maxMinorExclusive: bigint,
): number {
  const cap = maxLineQuantity(product.productKind);
  let lo = 0;
  let hi = cap;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const quote = quoteQuickBuy(product, mid, decor);
    if (quote && quote.lineTotalMinor < maxMinorExclusive) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
