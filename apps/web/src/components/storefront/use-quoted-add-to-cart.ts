'use client';

import { useCallback } from 'react';
import { formatPriceFromMinor, type ProductListItemDto } from '@bouquet-one/contracts';
import { trackEvent } from '@/lib/analytics';
import { cartLineKey, type CartLine } from '@/lib/cart';
import { pluralRu } from '@/lib/cart-labels';
import { addQuoteToCart, updateQuotedLine, type QuickQuote } from '@/lib/quick-buy';
import {
  defaultShade,
  quoteRoseDecor,
  roseDecorOptions,
  shadeLabel,
  type RoseDecorChoice,
  type RoseDecorOption,
} from '@/lib/rose-decoration';
import { useCartAddedDialog, type CartAddedDecoration } from './cart-added-dialog';
import { useRoseDecoration } from './rose-decoration-dialog';

/**
 * One "add to cart" path for every shelf card: roses go through the decoration dialog first,
 * everything else is added directly. Keeps pricing, analytics and the confirmation dialog
 * identical between the homepage strip, the catalog grids and the rose page.
 */
export function useQuotedAddToCart() {
  const { showAdded } = useCartAddedDialog();
  const { openDecoration } = useRoseDecoration();

  return useCallback(
    (
      product: ProductListItemDto,
      quote: QuickQuote,
      opts?: { entry?: 'catalog' | 'product' | 'cart' },
    ) => {
      const name = product.name?.trim() || 'Без названия';
      const decorOptions =
        product.productKind === 'STEM'
          ? Object.values(
              roseDecorOptions(product.optionGroups ?? [], quote.variantId, quote.flowersMinor),
            ).filter((row): row is RoseDecorOption => row != null)
          : [];
      // Add-ons the shelf had to pick (required groups); the decoration is labeled separately.
      const otherNames = quote.decorNames.filter((row) => row !== quote.decorOption?.value.name);

      // One label/total computation for the first add and for every later decoration edit.
      const summary = (choice: RoseDecorChoice | null, line: CartLine) => {
        const flowers = quote.unitMinor * BigInt(quote.qty);
        const total = flowers + BigInt(line.optionsTotalMinor ?? '0');
        const shade = shadeLabel(choice);
        return {
          total,
          totalLabel: formatPriceFromMinor(total.toString()),
          detail: [
            product.productKind === 'STEM'
              ? `${quote.qty} ${pluralRu(quote.qty, 'роза', 'розы', 'роз')}`
              : `${quote.qty} ${pluralRu(quote.qty, 'штука', 'штуки', 'штук')}`,
            ...otherNames,
            choice ? choice.option.value.name : null,
            shade && shade !== 'на выбор флориста' ? shade : null,
          ]
            .filter(Boolean)
            .join(' · '),
        };
      };

      const decorationFor = (
        line: CartLine,
        selected: RoseDecorChoice | null,
      ): CartAddedDecoration | null => {
        if (!selected || decorOptions.length === 0) return null;
        // The line's merge key moves with every shade change, so the editor follows that line.
        let key = cartLineKey(line);
        return {
          productId: product.id,
          variantId: quote.variantId,
          entry: opts?.entry ?? 'catalog',
          options: decorOptions,
          choice: selected,
          surchargeOf: (option) =>
            quoteRoseDecor({
              unitMinor: quote.unitMinor,
              qty: quote.qty,
              choice: { kind: option.kind, option, shade: defaultShade(option) },
              variantId: quote.variantId,
            }).decorMinor,
          onChange: (next) => {
            const updated = updateQuotedLine(product, quote, key, next);
            key = cartLineKey(updated);
            const labels = summary(next, updated);
            return { detail: labels.detail, totalLabel: labels.totalLabel };
          },
        };
      };

      const commit = (choice: RoseDecorChoice | null) => {
        const line = addQuoteToCart(product, quote, choice);
        const labels = summary(choice, line);
        trackEvent('add_to_cart', {
          productId: product.id,
          variantId: quote.variantId,
          quantity: quote.qty,
          productKind: product.productKind,
        });
        if (choice) {
          trackEvent('rose_added_to_cart', {
            productId: product.id,
            variantId: quote.variantId,
            quantity: quote.qty,
            decoration: choice.kind,
            shadeId: choice.shade?.id ?? '',
            totalMinor: labels.total.toString(),
          });
        }
        showAdded({
          name,
          imageUrl: product.primaryImageUrl,
          detail: labels.detail,
          totalLabel: labels.totalLabel,
          decoration: decorationFor(line, choice),
        });
      };

      if (product.productKind === 'STEM' && quote.decorOption) {
        const option = quote.decorOption;
        openDecoration({
          productId: product.id,
          productName: name,
          imageUrl: product.primaryImageUrl,
          variantId: quote.variantId,
          variantName: quote.variantName,
          qty: quote.qty,
          unitMinor: quote.unitMinor,
          groups: product.optionGroups ?? [],
          initial: { kind: option.kind, option, shade: defaultShade(option) },
          entry: opts?.entry ?? 'catalog',
          onConfirm: (choice) => commit(choice),
        });
        return;
      }
      commit(null);
    },
    [openDecoration, showAdded],
  );
}
