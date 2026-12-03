'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import {
  MAX_STEM_LINE_QUANTITY,
  MIN_STEM_LINE_QUANTITY,
  clampLineQuantity,
  formatPriceFromMinor,
  type ProductListItemDto,
} from '@bouquet-one/contracts';
import { trackEvent } from '@/lib/analytics';
import { pluralRu } from '@/lib/cart-labels';
import { addQuoteToCart, canQuickBuy, productHref, quoteQuickBuy } from '@/lib/quick-buy';
import { useCartAddedDialog } from './cart-added-dialog';
import { FavoriteButton } from './favorite-button';
import { CartGlyph } from './site-icons';

function rosesLabel(n: number): string {
  return `${n} ${pluralRu(n, 'роза', 'розы', 'роз')}`;
}

function money(minor: bigint | string): string {
  return formatPriceFromMinor(minor.toString());
}

/** Rose shelf: price per stem stays visible, the total updates with the stepper. */
export function HomeRoses({ products }: { products: ProductListItemDto[] }) {
  return (
    <ul className="sf-hr__row" role="list">
      {products.map((product, index) => (
        <li key={product.id} className="sf-hr__item">
          <RoseCard product={product} eager={index < 2} />
        </li>
      ))}
    </ul>
  );
}

function RoseCard({ product, eager }: { product: ProductListItemDto; eager: boolean }) {
  const { showAdded } = useCartAddedDialog();
  const [qty, setQtyState] = useState(MIN_STEM_LINE_QUANTITY);
  const [draft, setDraft] = useState(String(MIN_STEM_LINE_QUANTITY));
  const name = product.name?.trim() || 'Роза';
  const quote = quoteQuickBuy(product, qty, 'none');
  const quickBuy = quote != null && canQuickBuy(product);
  const href = `/products/${product.slug}`;
  const wasUnit = product.promotion ? product.promotion.originalPrice.minMinor : null;

  function setQty(next: number) {
    const value = clampLineQuantity('STEM', next);
    setQtyState(value);
    setDraft(String(value));
  }

  function commitDraft() {
    const parsed = Number.parseInt(draft, 10);
    setQty(Number.isNaN(parsed) ? qty : parsed);
  }

  function onBuy() {
    if (!quote) return;
    addQuoteToCart(product, quote);
    trackEvent('add_to_cart', {
      productId: product.id,
      variantId: quote.variantId,
      quantity: quote.qty,
      productKind: product.productKind,
    });
    showAdded({
      name,
      imageUrl: product.primaryImageUrl,
      detail: [rosesLabel(quote.qty), ...quote.decorNames].join(' · '),
      totalLabel: money(quote.lineTotalMinor),
    });
  }

  return (
    <article className="sf-pc sf-pc--rose">
      <div className="sf-pc__media">
        <Link href={href} tabIndex={-1} aria-hidden className="sf-pc__media-link">
          {product.primaryImageUrl ? (
            <Image
              src={product.primaryImageUrl}
              alt=""
              fill
              loading={eager ? 'eager' : 'lazy'}
              sizes="(max-width: 767px) 46vw, (max-width: 1199px) 30vw, 240px"
              className="object-cover"
            />
          ) : null}
        </Link>
        <FavoriteButton productId={product.id} slug={product.slug} className="sf-pc__fav" />
      </div>

      <div className="sf-pc__body">
        <h3 className="sf-pc__name">
          <Link href={href}>{name}</Link>
        </h3>
        {product.stemLengthCm ? (
          <p className="sf-pc__meta">Стебель {product.stemLengthCm} см</p>
        ) : null}

        {quote ? (
          <>
            <p className="sf-pc__price">
              <strong>{money(quote.unitMinor)}</strong>
              <span>/ ветка</span>
              {wasUnit ? <s>{money(wasUnit)}</s> : null}
            </p>

            {quickBuy ? (
              <>
                <div className="sf-pc__buy">
                  <div className="sf-qty" role="group" aria-label={`Количество роз «${name}»`}>
                    <button
                      type="button"
                      aria-label="Меньше"
                      disabled={qty <= MIN_STEM_LINE_QUANTITY}
                      onClick={() => setQty(qty - 1)}
                    >
                      −
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label="Количество роз"
                      value={draft}
                      onChange={(event) =>
                        setDraft(event.target.value.replace(/\D/g, '').slice(0, 3))
                      }
                      onBlur={commitDraft}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') commitDraft();
                      }}
                    />
                    <button
                      type="button"
                      aria-label="Больше"
                      disabled={qty >= MAX_STEM_LINE_QUANTITY}
                      onClick={() => setQty(qty + 1)}
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    className="sf-pc__cart"
                    onClick={onBuy}
                    aria-label={`В корзину: ${rosesLabel(quote.qty)} «${name}» за ${money(quote.lineTotalMinor)}`}
                  >
                    <CartGlyph />
                  </button>
                </div>
                <p className="sf-pc__total" aria-live="polite">
                  {rosesLabel(quote.qty)} — <strong>{money(quote.lineTotalMinor)}</strong>
                  {quote.decorNames.length > 0 ? (
                    <span> с учётом: {quote.decorNames.join(', ')}</span>
                  ) : null}
                </p>
              </>
            ) : (
              <Link href={productHref(product, quote)} className="sf-pc__choose">
                Выбрать длину
              </Link>
            )}
          </>
        ) : (
          <p className="sf-pc__meta">Цена уточняется</p>
        )}
      </div>
    </article>
  );
}
