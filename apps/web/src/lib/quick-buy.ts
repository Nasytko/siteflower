import {
  clampLineQuantity,
  maxLineQuantity,
  minLineQuantity,
  type ProductListItemDto,
  type ProductOptionGroupDto,
  type ProductOptionValueDto,
} from '@bouquet-one/contracts';
import { addToCart, cartLineKey, readCart, writeCart, type CartLine } from './cart';
import type { BudgetRange } from './catalog-budget';
import { estimateOptionsTotalMinor, resolveOptionSurchargeMinor } from './product-options';
import {
  decorDisplayLabels,
  decorKindOfValue,
  decorShadeParam,
  decorValueIds,
  defaultShade,
  quoteRoseDecor,
  roseDecorOptions,
  type RoseDecorChoice,
  type RoseDecorKind,
  type RoseDecorOption,
} from './rose-decoration';

/**
 * Decoration kind a quote may be priced with. There is deliberately no «Без оформления»: a rose
 * composition always carries a ribbon (§ 2), so an unpriced kind falls back to ribbon, then wrap.
 */
export type DecorKind = RoseDecorKind;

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
  const decoration = (decor ? byKind[decor] : undefined) ?? byKind.ribbon ?? byKind.wrap ?? null;
  let decorMissing = false;
  if (decoration) {
    selectedByGroup[decoration.group.id] = [decoration.value.id];
  } else if (product.productKind === 'STEM') {
    decorMissing = true;
  }

  // Required groups must carry a value or checkout rejects the line — except a second decoration.
  // Ribbon and packaging are two answers to one question (§ 3), so the group the shelf did not pick
  // stays empty on purpose; `resolvePricedOptions` satisfies it from the chosen decoration and
  // refuses a line that carries both.
  for (const group of groups) {
    if (!group.required || (selectedByGroup[group.id]?.length ?? 0) > 0) continue;
    const pick = cheapestValue(
      group.values
        .filter((value) => value.active && !(decoration && decorKindOfValue(group, value)))
        .map((value) => ({ group, value })),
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
    choice ??
    (quote.decorOption
      ? {
          kind: quote.decorOption.kind,
          option: quote.decorOption,
          shade: defaultShade(quote.decorOption),
        }
      : null);
  // § 3 — one decoration per line. A cart saved while the shelf still stacked the two decoration
  // groups carries both ids, and the order API refuses that line with «Оформление можно выбрать
  // только одно», so every decoration id goes through here.
  const decorIds = decorValueIds(product.optionGroups ?? []);
  const otherOptionIds = quote.optionValueIds.filter((id) => !decorIds.has(id));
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
    optionsTotalMinor: (
      priced.decorMinor +
      (quote.optionsTotalMinor - quote.decorMinor)
    ).toString(),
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
  maxMinorExclusive: bigint,
  decor?: DecorKind,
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

/**
 * Smallest stem count whose total (with decor) reaches a budget floor, mirroring
 * maxQtyUnderBudget on the other side of the band. Returns 0 when even the cap cannot reach it,
 * which is how the shelf learns a variety is simply not sold at that budget.
 */
export function minQtyOverBudget(
  product: ProductListItemDto,
  minMinorInclusive: bigint,
  decor?: DecorKind,
): number {
  const floor = minLineQuantity(product.productKind);
  const cap = maxLineQuantity(product.productKind);
  const top = quoteQuickBuy(product, cap, decor);
  if (!top || top.lineTotalMinor < minMinorInclusive) return 0;
  const bottom = quoteQuickBuy(product, floor, decor);
  if (bottom && bottom.lineTotalMinor >= minMinorInclusive) return floor;
  let lo = floor;
  let hi = cap;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const quote = quoteQuickBuy(product, mid, decor);
    if (quote && quote.lineTotalMinor >= minMinorInclusive) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/**
 * The stem count the whole shelf is quoted at for one money band.
 *
 * A band is a bouquet budget (§ money standard) while a stem card only carries a branch price, so
 * one fixed count breaks the page from both sides: 15 branches never reach «От 250 BYN» and they
 * overflow «До 100 BYN», which leaves the results line counting a grid of zero cards. The count
 * follows the band instead, so the widest set of varieties stays quotable inside it.
 *
 * `preferred` — the buyer's own pick, or the classic 15 — always wins when it already shows a card:
 * a band may not talk over a number the visitor just typed.
 */
export function bandQuantityForStems(
  products: ProductListItemDto[],
  budget: BudgetRange | null,
  preferred: number,
): number {
  const wanted = clampLineQuantity('STEM', preferred);
  if (!budget || products.length === 0) return wanted;

  // One window per variety: [first count reaching the floor, last count fitting the ceiling].
  const windows: Array<{ lo: number; hi: number }> = [];
  for (const product of products) {
    let lo = minLineQuantity(product.productKind);
    let hi = maxLineQuantity(product.productKind);
    if (budget.minMinor > 0) {
      const reach = minQtyOverBudget(product, BigInt(budget.minMinor));
      if (reach === 0) continue;
      lo = Math.max(lo, reach);
    }
    if (budget.maxMinor != null) {
      hi = Math.min(hi, maxQtyUnderBudget(product, BigInt(budget.maxMinor)));
    }
    if (hi >= lo) windows.push({ lo, hi });
  }
  if (windows.length === 0) return wanted;

  const covers = (qty: number) => windows.filter((w) => qty >= w.lo && qty <= w.hi).length;
  if (covers(wanted) > 0) return wanted;

  // How many varieties a count covers only changes at a window edge, so an edge is an optimum.
  // Widest coverage first; on a tie the count nearest what the buyer came with, then the bigger.
  const candidates = windows.flatMap((w) => [w.lo, w.hi]);
  const rank = (qty: number) => ({
    covers: covers(qty),
    near: -Math.abs(qty - wanted),
    qty,
  });
  let best = rank(candidates[0] ?? wanted);
  for (const candidate of candidates) {
    const next = rank(candidate);
    if (
      next.covers > best.covers ||
      (next.covers === best.covers &&
        (next.near > best.near || (next.near === best.near && next.qty > best.qty)))
    ) {
      best = next;
    }
  }
  // Gifts take an odd count (§ roses); stepping up keeps every window the count already fit.
  if (best.qty % 2 === 0 && covers(best.qty + 1) > 0) best = rank(best.qty + 1);
  return clampLineQuantity('STEM', best.qty);
}

/** The decoration value id of a quote, when the product offers one. */
export function decorValueIdOf(quote: QuickQuote): string | null {
  return quote.decorOption?.value.id ?? null;
}
