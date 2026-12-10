'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ProductOptionGroupDto } from '@bouquet-one/contracts';
import { formatPriceFromMinor } from '@/lib/media';
import { trackEvent } from '@/lib/analytics';
import {
  clearCart,
  readCart,
  cartLineKey,
  maxLineQuantity,
  minLineQuantity,
  removeFromCart,
  replaceCartLine,
  setCartQuantity,
  syncCardDraftWithCart,
  writeCart,
  type CartLine,
  type CartState,
} from '@/lib/cart';
import {
  cartCompositionCount,
  cartLineSubtitle,
  compositionCountLabel,
  isStemBouquetLine,
  stemCountLabel,
  unitPriceSuffix,
} from '@/lib/cart-labels';
import {
  decorChoiceFromLine,
  decorDisplayLabels,
  decorShadeParam,
  decorValueIds,
  singleDecorOptionIds,
} from '@/lib/rose-decoration';
import { resolveOptionSurchargeMinor } from '@/lib/product-options';
import { useRoseDecoration } from './rose-decoration-dialog';

/** Public product fields the cart needs to re-open the decoration picker. */
type CartProductResponse = {
  product?: { optionGroups?: ProductOptionGroupDto[] };
};

export function CartView() {
  const [cart, setCart] = useState<CartState>({ version: 1, items: [] });
  const [ready, setReady] = useState(false);
  const [decorBusy, setDecorBusy] = useState<string | null>(null);
  const [decorError, setDecorError] = useState<string | null>(null);
  const { openDecoration } = useRoseDecoration();

  /**
   * § 10 — the cart edits the decoration with the same picker as the shelf. A line caches only
   * ids, so the live palette is re-read from the catalogue before the dialog opens; prices are
   * rebuilt from that catalogue too, never from what the old line remembered.
   */
  async function editDecoration(line: CartLine, key: string) {
    if (!line.productSlug || decorBusy) return;
    setDecorBusy(key);
    setDecorError(null);
    try {
      const res = await fetch(`/api/v1/catalog/products/${encodeURIComponent(line.productSlug)}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error('product');
      const payload = (await res.json()) as CartProductResponse;
      const groups = payload.product?.optionGroups ?? [];
      const unitMinor = BigInt(line.unitPriceMinor ?? '0');
      const baseLineMinor = unitMinor * BigInt(line.quantity);
      const initial = decorChoiceFromLine(line, groups, baseLineMinor);
      if (!initial) {
        setDecorError('Оформление для этого букета подбирает флорист — напишите нам, чтобы изменить.');
        return;
      }
      const values = new Map(groups.flatMap((group) => group.values).map((row) => [row.id, row]));
      const decorIds = decorValueIds(groups);
      openDecoration({
        productId: line.productId,
        productName: line.productName ?? 'Букет',
        imageUrl: line.primaryImageUrl,
        variantId: line.variantId,
        variantName: line.variantName,
        qty: line.quantity,
        unitMinor,
        groups,
        initial,
        entry: 'cart',
        ctaLabel: 'Сохранить оформление',
        onConfirm: (choice, quote) => {
          // § 3 — one decoration per line, so paying out the replaced decoration means dropping
          // every decoration value the line remembered, not only the displayed one: a cart saved
          // while the shelf still filled both decoration groups carries a ribbon AND a wrap, which
          // the order API refuses («Оформление можно выбрать только одно»). The new price comes
          // from `quote.decorMinor`, so none of the stored decoration surcharges may stay on it.
          let droppedMinor = 0n;
          for (const id of line.optionValueIds ?? []) {
            const row = decorIds.has(id) ? values.get(id) : undefined;
            if (row)
              droppedMinor += resolveOptionSurchargeMinor(row, line.variantId, baseLineMinor);
          }
          const extras = BigInt(line.optionsTotalMinor ?? '0') - droppedMinor;
          update(
            replaceCartLine(cart, key, {
              ...line,
              optionValueIds: singleDecorOptionIds(
                line.optionValueIds ?? [],
                groups,
                choice.option.value.id,
              ),
              decorShade: decorShadeParam(choice) ?? undefined,
              optionsTotalMinor: (quote.decorMinor + (extras > 0n ? extras : 0n)).toString(),
              ...decorDisplayLabels(choice, quote.decorMinor),
            }),
          );
        },
      });
    } catch {
      setDecorError('Не удалось загрузить оформление. Обновите корзину и попробуйте снова.');
    } finally {
      setDecorBusy(null);
    }
  }

  useEffect(() => {
    const sync = () => setCart(readCart());
    sync();
    setReady(true);
    trackEvent('view_cart', { itemCount: cartCompositionCount(readCart()) });
    window.addEventListener('bouquet:cart', sync as EventListener);
    return () => window.removeEventListener('bouquet:cart', sync as EventListener);
  }, []);

  function update(next: CartState) {
    syncCardDraftWithCart(next);
    writeCart(next);
    setCart(next);
  }

  if (!ready) {
    return <p className="sf-cart-loading">Загрузка…</p>;
  }

  if (cart.items.length === 0) {
    return (
      <div className="sf-cart-empty">
        <p className="sf-cart-empty__title">Корзина пока пуста</p>
        <p className="sf-cart-empty__text">
          Выберите букет — мы бережно соберём и доставим в нужный момент.
        </p>
        <Link href="/catalog/bouquets" className="sf-cta sf-cart-empty__cta">
          Смотреть каталог
        </Link>
      </div>
    );
  }

  const subtotal = cart.items.reduce((sum, line) => {
    const unit = BigInt(line.unitPriceMinor ?? '0');
    const options = BigInt(line.optionsTotalMinor ?? '0');
    return sum + unit * BigInt(line.quantity) + options;
  }, 0n);
  const count = cartCompositionCount(cart);

  return (
    <div className="sf-cart">
      <ul className="sf-cart__list">
        {cart.items.filter((line) => !line.attachedToKey).map((line) => {
          const key = cartLineKey(line);
          const unit = BigInt(line.unitPriceMinor ?? '0');
          const options = BigInt(line.optionsTotalMinor ?? '0');
          const lineTotal = unit * BigInt(line.quantity) + options;
          const stemLine = isStemBouquetLine(line);
          const subtitle = cartLineSubtitle(line);
          const decorMinor = BigInt(line.decorTotalMinor ?? '0');
          const extras = options > decorMinor ? options - decorMinor : 0n;
          const attached = cart.items.filter((item) => item.attachedToKey === key);
          return (
            <li key={key} className="sf-cart__item">
              <Link
                href={`/products/${line.productSlug ?? ''}`}
                className="sf-cart__thumb"
              >
                {line.primaryImageUrl ? (
                  <Image
                    src={line.primaryImageUrl}
                    alt={line.productName ?? ''}
                    fill
                    className="object-cover"
                    sizes="112px"
                  />
                ) : null}
              </Link>

              <div className="sf-cart__body">
                <div className="sf-cart__top">
                  <div className="sf-cart__info">
                    <Link
                      href={`/products/${line.productSlug ?? ''}`}
                      className="sf-cart__name"
                    >
                      {line.productName ?? 'Букет'}
                    </Link>
                    {subtitle ? <p className="sf-cart__meta">{subtitle}</p> : null}
                    {!stemLine && line.variantName && subtitle !== line.variantName ? (
                      <p className="sf-cart__meta">{line.variantName}</p>
                    ) : null}
                    {line.decorName ? (
                      <p className="sf-cart__decor">
                        <span
                          className={`sf-cart__decor-swatch${
                            line.shadeHex ? '' : ' sf-cart__decor-swatch--wheel'
                          }`}
                          style={line.shadeHex ? { backgroundColor: line.shadeHex } : undefined}
                          aria-hidden
                        />
                        <span>{line.decorName.toLowerCase()}</span>
                        {line.shadeName ? (
                          <span className="sf-cart__decor-shade">
                            · {line.shadeName.toLowerCase()}
                          </span>
                        ) : null}
                        <span className="sf-cart__decor-price">
                          {line.decorTotalMinor && line.decorTotalMinor !== '0'
                            ? `+${formatPriceFromMinor(line.decorTotalMinor)}`
                            : 'включено'}
                        </span>
                        <button
                          type="button"
                          className="sf-cart__decor-edit"
                          disabled={decorBusy === key}
                          onClick={() => editDecoration(line, key)}
                        >
                          {decorBusy === key ? 'Загрузка…' : 'Изменить'}
                        </button>
                      </p>
                    ) : stemLine ? (
                      // A line saved before the decoration existed: the server already adds the
                      // mandatory ribbon, the buyer can still pick another one here.
                      <p className="sf-cart__decor sf-cart__decor--pending">
                        <span>Лента · на выбор флориста</span>
                        <button
                          type="button"
                          className="sf-cart__decor-edit"
                          disabled={decorBusy === key}
                          onClick={() => editDecoration(line, key)}
                        >
                          {decorBusy === key ? 'Загрузка…' : 'Выбрать оформление'}
                        </button>
                      </p>
                    ) : null}
                    {extras > 0n ? (
                      <p className="sf-cart__meta">
                        +{formatPriceFromMinor(extras.toString())} дополнения
                      </p>
                    ) : null}
                    {line.cardMessage ? (
                      <p className="sf-cart__card-note">Текст: {line.cardMessage}</p>
                    ) : null}
                    {attached.map((card) => {
                      const cardKey = cartLineKey(card);
                      const cardUnit = BigInt(card.unitPriceMinor ?? '0');
                      return (
                        <div key={cardKey} className="sf-cart__card">
                          <p className="sf-cart__card-name">
                            Открытка «{card.productName ?? 'открытка'}» ·{' '}
                            {formatPriceFromMinor(cardUnit.toString())}
                          </p>
                          <p className="sf-cart__card-note">
                            {card.cardMessage ? `Текст: ${card.cardMessage}` : 'Без текста'}
                          </p>
                          <button
                            type="button"
                            className="sf-cart__remove"
                            onClick={() => update(removeFromCart(cart, cardKey))}
                          >
                            Убрать открытку
                          </button>
                        </div>
                      );
                    })}
                    <p className="sf-cart__unit">
                      {formatPriceFromMinor(unit.toString())} {unitPriceSuffix(line.productKind)}
                      {stemLine
                        ? ` · цветы ${formatPriceFromMinor((unit * BigInt(line.quantity)).toString())}`
                        : ''}
                    </p>
                  </div>
                  <p className="sf-cart__line-total">
                    {formatPriceFromMinor(lineTotal.toString())}
                  </p>
                </div>

                <div className="sf-cart__actions">
                  <div
                    className="sf-cart-qty"
                    role="group"
                    aria-label={stemLine ? 'Количество веток в букете' : 'Количество'}
                  >
                    <button
                      type="button"
                      aria-label="Меньше"
                      disabled={line.quantity <= minLineQuantity(line.productKind)}
                      onClick={() =>
                        update(
                          setCartQuantity(
                            cart,
                            key,
                            Math.max(minLineQuantity(line.productKind), line.quantity - 1),
                          ),
                        )
                      }
                    >
                      −
                    </button>
                    <span>{line.quantity}</span>
                    <button
                      type="button"
                      aria-label="Больше"
                      disabled={line.quantity >= maxLineQuantity(line.productKind)}
                      onClick={() =>
                        update(setCartQuantity(cart, key, Math.min(maxLineQuantity(line.productKind), line.quantity + 1)))
                      }
                    >
                      +
                    </button>
                  </div>
                  {stemLine ? (
                    <span className="sf-cart__stem">{stemCountLabel(line.quantity)}</span>
                  ) : null}
                  <button
                    type="button"
                    className="sf-cart__remove"
                    onClick={() => {
                      trackEvent('remove_from_cart', { variantId: line.variantId });
                      update(removeFromCart(cart, key));
                    }}
                  >
                    Удалить
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {decorError ? (
        <p className="sf-cart__decor-error" role="alert">
          {decorError}
        </p>
      ) : null}

      <aside className="sf-cart__summary">
        <p className="sf-cart__summary-label">Ваш заказ</p>
        <p className="sf-cart__summary-count">{compositionCountLabel(count)}</p>
        <div className="sf-cart__summary-total">
          <span>Итого</span>
          <strong>{formatPriceFromMinor(subtotal.toString())}</strong>
        </div>
        <p className="sf-cart__summary-note">
          Точная сумма и доставка подтверждаются при оформлении
        </p>
        <Link href="/checkout" className="sf-cta sf-cart__checkout">
          Оформить заказ
        </Link>
        <div className="sf-cart__summary-links">
          <Link href="/catalog/bouquets">← В каталог</Link>
          <button type="button" onClick={() => update(clearCart())}>
            Очистить
          </button>
        </div>
      </aside>
    </div>
  );
}
