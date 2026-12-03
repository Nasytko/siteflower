'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatPriceFromMinor, type ProductListItemDto } from '@bouquet-one/contracts';
import { trackEvent } from '@/lib/analytics';
import { addQuoteToCart, canQuickBuyBouquet, quoteQuickBuy } from '@/lib/quick-buy';
import { useCartAddedDialog } from './cart-added-dialog';
import { FavoriteButton } from './favorite-button';
import { CartGlyph } from './site-icons';

/** 3×2 bouquet grid; `aside` (the florist card) spans both rows on desktop. */
export function HomeBouquets({
  products,
  aside,
}: {
  products: ProductListItemDto[];
  aside: ReactNode;
}) {
  return (
    <div className="sf-hb">
      <ul className="sf-hb__grid" role="list">
        {products.map((product) => (
          <li key={product.id} className="sf-hb__item">
            <BouquetCard product={product} />
          </li>
        ))}
      </ul>
      {aside}
    </div>
  );
}

function BouquetCard({ product }: { product: ProductListItemDto }) {
  const { showAdded } = useCartAddedDialog();
  const name = product.name?.trim() || 'Букет';
  const href = `/products/${product.slug}`;
  const priceLabel = product.promotion?.salePrice.label ?? product.price?.label ?? null;
  const originalLabel = product.promotion?.originalPrice.label ?? null;
  const quickBuy = canQuickBuyBouquet(product);

  function onBuy() {
    const quote = quoteQuickBuy(product, 1, 'none');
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
      detail: product.cardSubtitle ?? null,
      totalLabel: formatPriceFromMinor(quote.lineTotalMinor.toString()),
    });
  }

  return (
    <article className="sf-pc sf-pc--bouquet">
      <div className="sf-pc__media">
        <Link href={href} tabIndex={-1} aria-hidden className="sf-pc__media-link">
          {product.primaryImageUrl ? (
            <Image
              src={product.primaryImageUrl}
              alt=""
              fill
              loading="lazy"
              sizes="(max-width: 767px) 46vw, (max-width: 1199px) 30vw, 260px"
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
        {product.cardSubtitle ? <p className="sf-pc__meta">{product.cardSubtitle}</p> : null}
        <div className="sf-pc__foot">
          {priceLabel ? (
            <p className="sf-pc__price">
              <strong>{priceLabel}</strong>
              {originalLabel ? <s>{originalLabel}</s> : null}
            </p>
          ) : (
            <p className="sf-pc__meta">Цена уточняется</p>
          )}
          {quickBuy ? (
            <button
              type="button"
              className="sf-pc__cart"
              onClick={onBuy}
              aria-label={`В корзину: «${name}»`}
            >
              <CartGlyph />
            </button>
          ) : (
            <Link href={href} className="sf-pc__choose sf-pc__choose--sm">
              Выбрать
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
