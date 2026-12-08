import {
  clampLineQuantity,
  maxLineQuantity,
  type ProductListItemDto,
  type ProductOptionGroupDto,
  type ProductOptionValueDto,
} from '@bouquet-one/contracts';
import { addToCart, cartLineKey, readCart, writeCart, type CartLine } from './cart';
import { estimateOptionsTotalMinor, resolveOptionSurchargeMinor } from './product-options';
import {
  decorDisplayLabels,
  decorShadeParam,
  defaultShade,
  quoteRoseDecor,
  roseDecorOptions,
  type RoseDecorChoice,
  type RoseDecorKind,
  type RoseDecorOption,
} from './rose-decoration';

/**
 * Shelf-level decoration choice. There is deliberately no «Без оформления»: a rose composition
 * always carries a ribbon (§ 2), so the shelf only ever offers the two real kinds.
 */
export type DecorKind = RoseDecorKind;

export const DECOR_LABELS: Record<DecorKind, string> = {
  ribbon: 'Лента',
  wrap: 'Упаковка',
};

/** Decor chips worth showing: only kinds at least one product can actually deliver. */
export function availableDecorKinds(products: ProductListItemDto[]): DecorKind[] {
  const found = new Set<DecorKind>();
  for (const product of products) {
    const options = roseDecorOptions(product.optionGroups ?? [], product.defaultVariant?.id);
    if (options.ribbon) found.add('ribbon');
    if (options.wrap) found.add('wrap');
  }
  const kinds: DecorKind[] = [];
  if (found.has('ribbon')) kinds.push('ribbon');
  if (found.has('wrap')) kinds.push('wrap');
  // A catalogue that has not been linked to the decoration directory yet still renders its shelf.
  return kinds.length > 0 ? kinds : ['ribbon'];
}

export function defaultDecorKind(kinds: DecorKind[]): DecorKind {
  return kinds.includes('ribbon') ? 'ribbon' : 'wrap';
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
  /** Decoration option the shelf priced — the dialog seeds its kind + default shade from it. */
  decorOption: RoseDecorOption | null;
  /** Decoration surcharge inside optionsTotalMinor, so the dialog can show the rest separately. */
  decorMinor: bigint;
  /** Shelf asked for a decoration this product does not offer. */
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
 *
 * `decor` omitted → the product's own mandatory minimum (ribbon when offered).
 */
export function quoteQuickBuy(
  product: ProductListItemDto,
  qty: number,
  decor?: DecorKind,
): QuickQuote | null {
  const variant = product.defaultVariant;
  if (!variant) return null;
  let unitMinor: bigint;
  try {
    unitMinor = BigInt(variant.priceMinor);
  } catch {
    return null;
  }
  const safeQty = clampLineQuantity(product.productKind, qty);
  const groups = (product.optionGroups ?? []).filter((group) =>
    group.values.some((value) => value.active),
  );
  const flowersMinor = unitMinor * BigInt(safeQty);
  const selectedByGroup: Record<string, string[]> = {};

  const byKind =
    product.productKind === 'STEM' ? roseDecorOptions(groups, variant.id, flowersMinor) : {};
  const decoration =
    (decor ? byKind[decor] : undefined) ?? byKind.ribbon ?? byKind.wrap ?? null;
  let decorMissing = false;
  if (decoration) {
    selectedByGroup[decoration.group.id] = [decoration.value.id];
  } else if (product.productKind === 'STEM') {
    decorMissing = true;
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
    decorOption: decoration,
    decorMinor: decoration
      ? resolveOptionSurchargeMinor(decoration.value, variant.id, flowersMinor)
      : 0n,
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

/**
 * Builds the cart line of one quoted composition. Pure on purpose: the caller decides whether
 * the line is merged into the cart (first add) or replaces a line that is already there (the
 * «Добавлено в корзину» editor), because a different decoration is a different composition.
 */
export function buildQuotedLine(
  product: ProductListItemDto,
  quote: QuickQuote,
  choice?: RoseDecorChoice | null,
): CartLine {
  const picked: RoseDecorChoice | null =
    choice ?? (quote.decorOption ? { kind: quote.decorOption.kind, option: quote.decorOption, shade: defaultShade(quote.decorOption) } : null);
  const otherOptionIds = quote.optionValueIds.filter(
    (id) => id !== quote.decorOption?.value.id,
  );
  const optionValueIds = picked ? [...otherOptionIds, picked.option.value.id] : otherOptionIds;
  const priced = quoteRoseDecor({
    unitMinor: quote.unitMinor,
    qty: quote.qty,
    choice: picked,
    variantId: quote.variantId,
  });
  return {
    productId: product.id,
    variantId: quote.variantId,
    quantity: quote.qty,
    productKind: product.productKind,
    optionValueIds: optionValueIds.length ? optionValueIds : undefined,
    decorShade: decorShadeParam(picked) ?? undefined,
    productName: product.name?.trim() || 'Без названия',
    productSlug: product.slug,
    variantName: quote.variantName,
    unitPriceMinor: quote.unitMinor.toString(),
    // Non-decoration options from the shelf quote stay charged; the decoration is re-priced here.
    optionsTotalMinor: (priced.decorMinor + (quote.optionsTotalMinor - quote.decorMinor)).toString(),
    primaryImageUrl: product.primaryImageUrl,
    ...decorDisplayLabels(picked, priced.decorMinor),
  };
}

/**
 * Persists a quoted rose line. `choice` carries the decoration value + shade so the same roses
 * in two shades stay two compositions (§ 10) and the surcharge stays once per composition.
 * Without a choice the shelf's own default decoration (already priced into the quote) is kept.
 */
export function addQuoteToCart(
  product: ProductListItemDto,
  quote: QuickQuote,
  choice?: RoseDecorChoice | null,
): CartLine {
  const line = buildQuotedLine(product, quote, choice);
  writeCart(addToCart(readCart(), line));
  return line;
}

/**
 * Re-applies a decoration to the line the buyer just added, from the «Добавлено в корзину»
 * window. The old line is dropped before merging so that picking a shade another composition
 * already uses cannot leave two lines with the same merge key.
 */
export function updateQuotedLine(
  product: ProductListItemDto,
  quote: QuickQuote,
  previousKey: string,
  choice: RoseDecorChoice,
): CartLine {
  const line = buildQuotedLine(product, quote, choice);
  const cart = readCart();
  writeCart(
    addToCart(
      { ...cart, items: cart.items.filter((item) => cartLineKey(item) !== previousKey) },
      line,
    ),
  );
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

/** The decoration value id of a quote, when the product offers one. */
export function decorValueIdOf(quote: QuickQuote): string | null {
  return quote.decorOption?.value.id ?? null;
}
