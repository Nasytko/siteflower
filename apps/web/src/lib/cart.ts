/**
 * Client cart — productId/variantId/quantity (+ optional optionValueIds).
 * Display fields are UX cache; server re-quotes on validate/checkout.
 * Option surcharges are never trusted from the browser.
 *
 * For STEM products, `quantity` is stem count inside **one** assembled bouquet
 * (7 roses + ribbon = one cart composition, not seven bouquets).
 */

import {
  MAX_LINE_QUANTITY,
  clampLineQuantity,
  maxLineQuantity,
  minLineQuantity,
  type ProductKind,
} from '@bouquet-one/contracts';

export const CART_STORAGE_KEY = 'bouquet-one:cart:v1';
export const MAX_LINE_QTY = MAX_LINE_QUANTITY;
export { clampLineQuantity, maxLineQuantity, minLineQuantity };
export const CARD_MESSAGE_MAX = 200;

export type CartLine = {
  productId: string;
  variantId: string;
  quantity: number;
  /** Selected ProductOptionValue ids (server-validated at checkout). */
  optionValueIds?: string[];
  /**
   * Shade of the chosen decoration. Ids only — the name/HEX/price are re-read server-side.
   * Part of the line identity: the same roses in different shades stay separate compositions.
   */
  decorShade?: { valueId: string; shadeId: string };
  /**
   * Display cache of that decoration (§ 10 shows «упаковка · кремовая»). Only decorShade reaches
   * the API; these strings are never priced and refresh whenever the line is rewritten.
   */
  decorName?: string;
  shadeName?: string;
  shadeHex?: string | null;
  /** Cached decoration surcharge for the whole composition (§ 10 shows it apart from flowers). */
  decorTotalMinor?: string;
  /** Display cache — STEM means qty = stems in one bouquet. */
  productKind?: ProductKind;
  /** Display cache only — never trust for checkout totals. */
  productName?: string;
  productSlug?: string;
  variantName?: string;
  /** Variant unit after promo, excluding options (mirrors OrderItem.unitPriceMinor). */
  unitPriceMinor?: string;
  /** Cached option surcharges for the line; omit/0 when none. Not baked into unitPriceMinor. */
  optionsTotalMinor?: string;
  primaryImageUrl?: string | null;
  /** Words for this postcard. Shown in the cart and sent with the order. */
  cardMessage?: string;
  /** This line is a postcard that can carry an inscription. */
  inscription?: boolean;
  /** Cart line key of the bouquet this postcard belongs to. */
  attachedToKey?: string;
};

export type CartState = {
  version: 1;
  items: CartLine[];
};

export function emptyCart(): CartState {
  return { version: 1, items: [] };
}

/** Merge identity: same variant with different options/shade or a different bouquet = separate lines. */
export function cartLineKey(line: {
  variantId: string;
  optionValueIds?: readonly string[];
  decorShade?: { valueId: string; shadeId: string };
  attachedToKey?: string;
}): string {
  const opts = [...(line.optionValueIds ?? [])].filter(Boolean).sort().join(',');
  const shade = line.decorShade ? `#${line.decorShade.valueId}:${line.decorShade.shadeId}` : '';
  const parent = line.attachedToKey ? `@${line.attachedToKey}` : '';
  return `${line.variantId}:${opts}${shade}${parent}`;
}

function normalizeDecorShade(
  value: { valueId?: unknown; shadeId?: unknown } | null | undefined,
): { valueId: string; shadeId: string } | undefined {
  if (
    !value ||
    typeof value.valueId !== 'string' ||
    typeof value.shadeId !== 'string' ||
    !value.valueId ||
    !value.shadeId
  ) {
    return undefined;
  }
  return { valueId: value.valueId, shadeId: value.shadeId };
}

function normalizeOptionValueIds(ids: string[] | undefined): string[] | undefined {
  if (!ids || ids.length === 0) return undefined;
  return [...new Set(ids.filter(Boolean))];
}

/** localStorage is buyer-editable: the decoration labels are capped and never rendered raw. */
function normalizeDecorText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 60) : undefined;
}

function normalizeShadeHex(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) return undefined;
  return value.toLowerCase();
}

function normalizeMinorString(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
  return value;
}

export function parseCart(raw: string | null): CartState {
  if (!raw) return emptyCart();
  try {
    const parsed = JSON.parse(raw) as CartState;
    if (parsed?.version !== 1 || !Array.isArray(parsed.items)) return emptyCart();
    return {
      version: 1,
      items: parsed.items
        .filter(
          (item) =>
            typeof item?.productId === 'string' &&
            typeof item?.variantId === 'string' &&
            Number.isInteger(item.quantity) &&
            item.quantity > 0,
        )
        .map((item) => ({
          ...item,
          optionValueIds: normalizeOptionValueIds(
            Array.isArray(item.optionValueIds)
              ? item.optionValueIds.filter((id): id is string => typeof id === 'string')
              : undefined,
          ),
          decorShade: normalizeDecorShade(item.decorShade),
          decorName: normalizeDecorText(item.decorName),
          shadeName: normalizeDecorText(item.shadeName),
          shadeHex: normalizeShadeHex(item.shadeHex),
          decorTotalMinor: normalizeMinorString(item.decorTotalMinor),
          cardMessage:
            typeof item.cardMessage === 'string' && item.cardMessage.trim()
              ? item.cardMessage.trim().slice(0, CARD_MESSAGE_MAX)
              : undefined,
          inscription: item.inscription === true ? true : undefined,
          attachedToKey:
            typeof item.attachedToKey === 'string' && item.attachedToKey
              ? item.attachedToKey
              : undefined,
        })),
    };
  } catch {
    return emptyCart();
  }
}

export function readCart(): CartState {
  if (typeof window === 'undefined') return emptyCart();
  return parseCart(window.localStorage.getItem(CART_STORAGE_KEY));
}

export function writeCart(state: CartState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent('bouquet:cart', { detail: state }));
  } catch {
    /* ignore */
  }
}

/** Raw sum of line quantities (stems + bouquet units + gifts). Prefer cartCompositionCount for UX. */
export function cartItemCount(state: CartState): number {
  return state.items.reduce((sum, line) => sum + line.quantity, 0);
}

export { cartCompositionCount } from '@/lib/cart-labels';

export function addToCart(state: CartState, line: CartLine): CartState {
  const max = maxLineQuantity(line.productKind);
  const qty = clampLineQuantity(line.productKind, line.quantity);
  const optionValueIds = normalizeOptionValueIds(line.optionValueIds);
  const decorShade = normalizeDecorShade(line.decorShade);
  const key = cartLineKey({ variantId: line.variantId, optionValueIds, decorShade });
  const existing = state.items.find((i) => cartLineKey(i) === key);
  if (existing) {
    return {
      version: 1,
      items: state.items.map((i) =>
        cartLineKey(i) === key
          ? {
              ...i,
              ...line,
              optionValueIds,
              decorShade,
              quantity: Math.min(max, i.quantity + qty),
            }
          : i,
      ),
    };
  }
  return {
    version: 1,
    items: [...state.items, { ...line, optionValueIds, decorShade, quantity: qty }],
  };
}

export function setCartQuantity(
  state: CartState,
  lineKey: string,
  quantity: number,
): CartState {
  if (quantity < 1) {
    return {
      version: 1,
      items: state.items.filter((i) => cartLineKey(i) !== lineKey),
    };
  }
  return {
    version: 1,
    items: state.items.map((i) =>
      cartLineKey(i) === lineKey
        ? { ...i, quantity: clampLineQuantity(i.productKind, quantity) }
        : i,
    ),
  };
}

export function removeFromCart(state: CartState, lineKey: string): CartState {
  return {
    version: 1,
    items: state.items.filter(
      (i) => cartLineKey(i) !== lineKey && i.attachedToKey !== lineKey,
    ),
  };
}

/**
 * Rewrites one line in place (the cart decoration editor). Attached postcards follow the new
 * key, otherwise editing a bouquet would silently orphan its card.
 */
export function replaceCartLine(state: CartState, lineKey: string, line: CartLine): CartState {
  const existing = state.items.find((item) => cartLineKey(item) === lineKey);
  if (!existing) return addToCart(state, line);
  const optionValueIds = normalizeOptionValueIds(line.optionValueIds);
  const decorShade = normalizeDecorShade(line.decorShade);
  const merged: CartLine = {
    ...existing,
    ...line,
    optionValueIds,
    decorShade,
    quantity: clampLineQuantity(
      line.productKind ?? existing.productKind,
      line.quantity || existing.quantity,
    ),
  };
  const nextKey = cartLineKey(merged);
  // The new decoration can match a composition the buyer already has. Folding it in keeps the
  // cart free of two rows with one merge key, which quantity controls could not tell apart.
  const twin = nextKey === lineKey ? undefined : state.items.find((i) => cartLineKey(i) === nextKey);
  const row = twin
    ? {
        ...merged,
        quantity: Math.min(
          maxLineQuantity(merged.productKind),
          merged.quantity + twin.quantity,
        ),
      }
    : merged;
  return {
    version: 1,
    items: state.items.flatMap((item) => {
      const key = cartLineKey(item);
      if (key === lineKey) return [row];
      if (item.attachedToKey === lineKey) return [{ ...item, attachedToKey: nextKey }];
      if (key === nextKey) return [];
      return [item];
    }),
  };
}

export function setLineCardMessage(
  state: CartState,
  lineKey: string,
  message: string,
): CartState {
  const value = message.slice(0, CARD_MESSAGE_MAX);
  return {
    version: 1,
    items: state.items.map((item) =>
      cartLineKey(item) === lineKey
        ? { ...item, cardMessage: value || undefined, inscription: true }
        : item,
    ),
  };
}

/** One order field, labeled so each text stays with its bouquet or postcard. */
export function formatOrderCardMessage(items: CartLine[]): string | null {
  const lines = items.flatMap((line) => {
    const text = line.cardMessage?.trim();
    if (!text) return [];
    const parent = line.attachedToKey
      ? items.find((item) => cartLineKey(item) === line.attachedToKey)
      : undefined;
    const label = parent?.productName ?? line.productName ?? 'Открытка';
    return [`${parent ? 'К' : 'На'} «${label}»: ${text}`];
  });
  if (lines.length === 0) return null;
  return lines.join('\n').slice(0, 500);
}

export function clearCart(): CartState {
  writeCardDraft('');
  return emptyCart();
}

/** Postcard text typed on the product page; prefilled into checkout `cardMessage`. */
export const CARD_DRAFT_STORAGE_KEY = 'bouquet-one:card-draft:v1';

export function readCardDraft(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(CARD_DRAFT_STORAGE_KEY) ?? '').slice(0, CARD_MESSAGE_MAX);
  } catch {
    return '';
  }
}

export function writeCardDraft(message: string): void {
  if (typeof window === 'undefined') return;
  try {
    const value = message.slice(0, CARD_MESSAGE_MAX);
    if (value.trim()) window.localStorage.setItem(CARD_DRAFT_STORAGE_KEY, value);
    else window.localStorage.removeItem(CARD_DRAFT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** Drop the postcard draft when the cart has no lines (clear / last-item remove). */
export function syncCardDraftWithCart(state: CartState): void {
  if (state.items.length === 0) {
    writeCardDraft('');
  }
}
