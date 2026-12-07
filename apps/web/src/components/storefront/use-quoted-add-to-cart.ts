'use client';

import { useCallback } from 'react';
import { formatPriceFromMinor, type ProductListItemDto } from '@bouquet-one/contracts';
import { trackEvent } from '@/lib/analytics';
import { pluralRu } from '@/lib/cart-labels';
import { addQuoteToCart, type QuickQuote } from '@/lib/quick-buy';
import {
  ROSE_DECOR_SUMMARY,
  defaultShade,
  shadeLabel,
  type RoseDecorChoice,
} from '@/lib/rose-decoration';
import { useCartAddedDialog } from './cart-added-dialog';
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
      opts?: { detail?: string | null; entry?: 'catalog' | 'product' },
    ) => {
      const name = product.name?.trim() || 'Без названия';

      const commit = (choice: RoseDecorChoice | null) => {
        const line = addQuoteToCart(product, quote, choice);
        const flowers = quote.unitMinor * BigInt(quote.qty);
        const total = flowers + BigInt(line.optionsTotalMinor ?? '0');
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
            totalMinor: total.toString(),
          });
        }
        const shade = shadeLabel(choice);
        showAdded({
          name,
          imageUrl: product.primaryImageUrl,
          detail:
            opts?.detail ??
            [
              product.productKind === 'STEM'
                ? `${quote.qty} ${pluralRu(quote.qty, 'роза', 'розы', 'роз')}`
                : `${quote.qty} ${pluralRu(quote.qty, 'штука', 'штуки', 'штук')}`,
              choice ? ROSE_DECOR_SUMMARY[choice.kind] : null,
              shade && shade !== 'на выбор флориста' ? shade : null,
            ]
              .filter(Boolean)
              .join(' · '),
          totalLabel: formatPriceFromMinor(total.toString()),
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
