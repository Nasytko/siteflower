/**
 * Server-authoritative cart validation & pricing.
 * Client-sent prices are never trusted as commercial truth.
 */
import type {
  CheckoutCartLineInput,
  CheckoutValidateIssueDto,
  CheckoutValidatedLineDto,
  CommercialAvailability,
  FulfillmentType,
  OrderConfirmedQuote,
  PricedOptionSelection,
  ProductKind,
  PromotionType,
} from '@bouquet-one/contracts';
import {
  MAX_LINE_QUANTITY,
  MAX_STEM_LINE_QUANTITY,
  computeLinePriceMinor,
  formatPriceFromMinor,
  maxLineQuantity,
  minLineQuantity,
} from '@bouquet-one/contracts';
import { isEffectivelyPublished } from '../catalog/catalog.logic';

export { MAX_LINE_QUANTITY };
export const MAX_CART_LINES = 30;

export type VariantPriceSource = {
  product: {
    id: string;
    name: string;
    slug: string;
    erpSku: string | null;
    lifecycle: string;
    availability: CommercialAvailability;
    currency: string;
    /** STEM allows larger stem counts per line. */
    productKind?: ProductKind;
    publishAt: Date | null;
    publishedAt: Date | null;
    unpublishAt: Date | null;
    primaryImageUrl: string | null;
  };
  variant: {
    id: string;
    name: string;
    status: string;
    /** Regular price. */
    priceMinor: bigint;
    /** Price after any currently effective promotion (equals priceMinor when none). */
    effectivePriceMinor: bigint;
    promotionType: PromotionType | null;
  } | null;
};

/**
 * Server-side validated line — includes ERP SKUs for order persistence.
 * Public `CheckoutValidatedLineDto` deliberately omits them.
 */
export type ValidatedCartLine = CheckoutValidatedLineDto & {
  productErpSku: string | null;
  originalUnitPriceMinor: string | null;
  promotionType: PromotionType | null;
};

function decorShadeKey(line: { decorShade?: { valueId: string; shadeId: string } | null }): string {
  const shade = line.decorShade;
  // Same roses with a different shade (or a different decoration) are different compositions.
  return shade ? `${shade.valueId}#${shade.shadeId}` : '';
}

function lineMergeKey(line: CheckoutCartLineInput): string {
  const opts = [...(line.optionValueIds ?? [])].sort().join(',');
  return `${line.productId}:${line.variantId}:${opts}:${decorShadeKey(line)}`;
}

export function validateCartLines(input: {
  lines: CheckoutCartLineInput[];
  resolve: (productId: string, variantId: string) => VariantPriceSource | null;
  /**
   * Resolve selected option value ids to priced selections.
   * When omitted, optionValueIds are rejected if present.
   */
  resolveOptions?: (
    productId: string,
    variantId: string,
    optionValueIds: string[] | undefined,
    /** Flower/stem line total after promo (unit × qty), before options. */
    baseLineMinor: bigint,
    /** Decoration context: kind decides whether a decoration is mandatory. */
    ctx?: { productKind?: ProductKind; decorShade?: { valueId: string; shadeId: string } | null },
  ) => { ok: true; selections: PricedOptionSelection[] } | { ok: false; message: string };
  priorUnitPrices?: Map<string, bigint>;
  now?: Date;
}): {
  ok: boolean;
  items: ValidatedCartLine[];
  issues: CheckoutValidateIssueDto[];
  subtotalMinor: bigint;
} {
  const now = input.now ?? new Date();
  const issues: CheckoutValidateIssueDto[] = [];
  const items: ValidatedCartLine[] = [];
  let subtotal = 0n;

  if (input.lines.length === 0) {
    return {
      ok: false,
      items: [],
      issues: [
        {
          code: 'QUANTITY_INVALID',
          productId: '',
          variantId: '',
          message: 'Корзина пуста',
        },
      ],
      subtotalMinor: 0n,
    };
  }

  if (input.lines.length > MAX_CART_LINES) {
    return {
      ok: false,
      items: [],
      issues: [
        {
          code: 'QUANTITY_INVALID',
          productId: '',
          variantId: '',
          message: `В корзине слишком много позиций (максимум ${MAX_CART_LINES})`,
        },
      ],
      subtotalMinor: 0n,
    };
  }

  // Merge duplicate variant+options lines
  const merged = new Map<string, CheckoutCartLineInput>();
  for (const line of input.lines) {
    const key = lineMergeKey(line);
    const existing = merged.get(key);
    if (existing) {
      existing.quantity += line.quantity;
    } else {
      merged.set(key, {
        ...line,
        optionValueIds: line.optionValueIds ? [...line.optionValueIds] : undefined,
      });
    }
  }

  for (const line of merged.values()) {
    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > MAX_STEM_LINE_QUANTITY
    ) {
      issues.push({
        code: 'QUANTITY_INVALID',
        productId: line.productId,
        variantId: line.variantId,
        message: `Количество должно быть от 1 до ${MAX_LINE_QUANTITY}`,
      });
      continue;
    }

    const resolved = input.resolve(line.productId, line.variantId);
    if (!resolved || !resolved.variant) {
      issues.push({
        code: 'NOT_FOUND',
        productId: line.productId,
        variantId: line.variantId,
        message: 'Товар или вариант не найден',
      });
      continue;
    }

    const { product, variant } = resolved;

    const lineMin = minLineQuantity(product.productKind);
    const lineMax = maxLineQuantity(product.productKind);
    if (line.quantity < lineMin || line.quantity > lineMax) {
      issues.push({
        code: 'QUANTITY_INVALID',
        productId: product.id,
        variantId: variant.id,
        message:
          product.productKind === 'STEM' && line.quantity < lineMin
            ? `«${product.name}»: минимальный заказ — ${lineMin} шт.`
            : `Количество должно быть от ${lineMin} до ${lineMax}`,
      });
      continue;
    }

    if (!isEffectivelyPublished(product, now) || product.lifecycle === 'ARCHIVED') {
      issues.push({
        code: 'PRODUCT_UNAVAILABLE',
        productId: product.id,
        variantId: variant.id,
        message: `«${product.name}» сейчас нельзя заказать`,
      });
      continue;
    }

    if (product.availability === 'TEMPORARILY_UNAVAILABLE') {
      issues.push({
        code: 'PRODUCT_UNAVAILABLE',
        productId: product.id,
        variantId: variant.id,
        message: `«${product.name}» временно недоступен`,
      });
      continue;
    }

    if (variant.status !== 'ACTIVE') {
      issues.push({
        code: 'VARIANT_UNAVAILABLE',
        productId: product.id,
        variantId: variant.id,
        message: `Этот вариант «${product.name}» сейчас недоступен. Выберите другой размер.`,
      });
      continue;
    }

    // Promotional price is commercial truth at checkout time for the variant base.
    const baseUnit = variant.effectivePriceMinor;
    const baseLineMinor = baseUnit * BigInt(line.quantity);
    let optionSelections: PricedOptionSelection[] = [];
    if (line.optionValueIds && line.optionValueIds.length > 0 && !input.resolveOptions) {
      issues.push({
        code: 'OPTION_INVALID',
        productId: product.id,
        variantId: variant.id,
        message: 'Опции товара временно недоступны для оформления',
      });
      continue;
    }
    if (input.resolveOptions) {
      const opt = input.resolveOptions(
        product.id,
        variant.id,
        line.optionValueIds,
        baseLineMinor,
        { productKind: product.productKind, decorShade: line.decorShade ?? null },
      );
      if (!opt.ok) {
        issues.push({
          code: 'OPTION_INVALID',
          productId: product.id,
          variantId: variant.id,
          message: opt.message,
        });
        continue;
      }
      optionSelections = opt.selections;
    }

    const promoted = baseUnit < variant.priceMinor;
    const priced = computeLinePriceMinor({
      quantity: line.quantity,
      baseUnitPriceMinor: baseUnit,
      options: optionSelections,
    });
    const prior = input.priorUnitPrices?.get(variant.id);
    if (prior != null && prior !== baseUnit) {
      issues.push({
        code: 'PRICE_CHANGED',
        productId: product.id,
        variantId: variant.id,
        message: `Цена букета «${product.name}» изменилась с ${formatPriceFromMinor(prior)} на ${formatPriceFromMinor(baseUnit)}.`,
        previousUnitPriceMinor: prior.toString(),
        currentUnitPriceMinor: baseUnit.toString(),
      });
    }

    items.push({
      productId: product.id,
      variantId: variant.id,
      quantity: line.quantity,
      productName: product.name,
      productSlug: product.slug,
      productErpSku: product.erpSku ?? null,
      variantName: variant.name,
      primaryImageUrl: product.primaryImageUrl,
      availability: product.availability,
      unitPriceMinor: priced.unitPriceMinor.toString(),
      baseUnitPriceMinor: priced.baseUnitPriceMinor.toString(),
      optionsTotalMinor: priced.optionsTotalMinor.toString(),
      optionsSnapshot: priced.optionsSnapshot,
      lineTotalMinor: priced.lineTotalMinor.toString(),
      currency: 'BYN',
      originalUnitPriceMinor: promoted ? variant.priceMinor.toString() : null,
      promotionType: promoted ? variant.promotionType : null,
    });
    subtotal += priced.lineTotalMinor;
  }

  const blocking = issues.filter((i) => i.code !== 'PRICE_CHANGED');
  return {
    ok: blocking.length === 0 && items.length > 0,
    items,
    issues,
    subtotalMinor: subtotal,
  };
}

function compositionKey(line: {
  productId: string;
  variantId: string;
  optionValueIds?: string[];
}): string {
  const opts = [...(line.optionValueIds ?? [])].sort().join(',');
  return `${line.productId}:${line.variantId}:${opts}`;
}

function quoteLineKey(line: {
  productId: string;
  variantId: string;
  optionValueIds?: string[];
  decorShade?: { valueId: string; shadeId: string } | null;
}): string {
  return `${compositionKey(line)}:${decorShadeKey(line)}`;
}

/** Server-resolved shade of a priced line, taken from the snapshot the pricing produced. */
function decorShadeFromSnapshot(
  snapshot: Array<{ valueId: string; shadeId?: string | null }>,
): { valueId: string; shadeId: string } | null {
  const hit = snapshot.find((entry) => entry.shadeId);
  return hit?.shadeId ? { valueId: hit.valueId, shadeId: hit.shadeId } : null;
}

/**
 * True when the buyer-confirmed quote matches the freshly priced cart + delivery fee.
 * Composition (product/variant/qty/options) must also match `lines`.
 */
export function confirmedQuoteMatches(input: {
  confirmed: OrderConfirmedQuote;
  lines: CheckoutCartLineInput[];
  fulfillmentType: FulfillmentType;
  pricedItems: Array<{
    productId: string;
    variantId: string;
    quantity: number;
    unitPriceMinor: string;
    optionsTotalMinor: string;
    lineTotalMinor: string;
    optionsSnapshot: Array<{ valueId: string; shadeId?: string | null }>;
  }>;
  subtotalMinor: bigint;
  deliveryFeeMinor: bigint;
  totalMinor: bigint;
}): boolean {
  const { confirmed } = input;
  if (confirmed.fulfillmentType !== input.fulfillmentType) return false;
  if (confirmed.subtotalMinor !== input.subtotalMinor.toString()) return false;
  if (confirmed.deliveryFeeMinor !== input.deliveryFeeMinor.toString()) return false;
  if (confirmed.totalMinor !== input.totalMinor.toString()) return false;

  const requestKeys = new Map<string, number>();
  for (const line of input.lines) {
    const key = quoteLineKey(line);
    requestKeys.set(key, (requestKeys.get(key) ?? 0) + line.quantity);
  }

  const confirmedKeys = new Map<string, OrderConfirmedQuote['items'][number]>();
  for (const line of confirmed.items) {
    const key = quoteLineKey(line);
    if (confirmedKeys.has(key)) return false;
    confirmedKeys.set(key, line);
  }

  if (requestKeys.size !== confirmedKeys.size) return false;
  for (const [key, qty] of requestKeys) {
    const c = confirmedKeys.get(key);
    if (!c || c.quantity !== qty) return false;
  }

  if (input.pricedItems.length !== confirmed.items.length) return false;

  const pricedByKey = new Map<string, (typeof input.pricedItems)[number]>();
  // A quote confirmed before a shade existed (legacy client, or the server backfilling
  // «На выбор флориста») must still match. Only used when the exact shade key misses and the
  // composition is unambiguous — never lets a wrong shade through silently.
  const pricedByComposition = new Map<string, (typeof input.pricedItems)[number] | null>();
  for (const item of input.pricedItems) {
    const optionValueIds = item.optionsSnapshot.map((o) => o.valueId);
    const key = quoteLineKey({
      productId: item.productId,
      variantId: item.variantId,
      optionValueIds,
      decorShade: decorShadeFromSnapshot(item.optionsSnapshot),
    });
    pricedByKey.set(key, item);
    const composition = compositionKey({
      productId: item.productId,
      variantId: item.variantId,
      optionValueIds,
    });
    pricedByComposition.set(
      composition,
      pricedByComposition.has(composition) ? null : item,
    );
  }

  for (const [key, cLine] of confirmedKeys) {
    const priced =
      pricedByKey.get(key) ??
      (cLine.decorShade ? undefined : (pricedByComposition.get(compositionKey(cLine)) ?? undefined));
    if (!priced) return false;
    if (priced.quantity !== cLine.quantity) return false;
    if (priced.unitPriceMinor !== cLine.unitPriceMinor) return false;
    if (priced.optionsTotalMinor !== cLine.optionsTotalMinor) return false;
    if (priced.lineTotalMinor !== cLine.lineTotalMinor) return false;
  }

  return true;
}
