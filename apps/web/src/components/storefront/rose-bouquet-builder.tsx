'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import {
  MAX_STEM_LINE_QUANTITY,
  MIN_STEM_LINE_QUANTITY,
  ROSE_QTY_CHIPS,
  clampLineQuantity,
  formatPriceFromMinor,
  type ProductListItemDto,
} from '@bouquet-one/contracts';
import { pluralRu } from '@/lib/cart-labels';
import { canQuickBuy, productHref, type QuickQuote } from '@/lib/quick-buy';
import { NoMatchState } from './catalog-empty-state';
import { useQuotedAddToCart } from './use-quoted-add-to-cart';
import { CartGlyph } from './site-icons';

export type QuotedStem = { product: ProductListItemDto; quote: QuickQuote | null };

type Props = {
  /** Stems that fit the money band — the very set the results line above counts. */
  items: QuotedStem[];
  qty: number;
  onQty: (qty: number) => void;
  budgetLabel: string | null;
  /** The same URL without the money band, for the shared empty state. */
  clearBudgetHref: string;
  /** Most roses the ceiling still affords — the way out of a budget that is too tight. */
  budgetHint: number | null;
};

function rosesLabel(n: number): string {
  return `${n} ${pluralRu(n, 'роза', 'розы', 'роз')}`;
}

function money(minor: bigint): string {
  return formatPriceFromMinor(minor.toString());
}

function clampQty(n: number, fallback: number): number {
  if (!Number.isFinite(n)) return fallback;
  return clampLineQuantity('STEM', n);
}

/** Roses catalog page: the stem count is the builder's choice, money belongs to the filter band. */
export function RoseBouquetBuilder({
  items,
  qty,
  onQty,
  budgetLabel,
  clearBudgetHref,
  budgetHint,
}: Props) {
  const [qtyDraft, setQtyDraft] = useState(String(qty));
  // A money band can re-price the shelf at another count (§ budget-as-bouquet-total), so the field
  // follows a count it did not type instead of quoting one number and showing another.
  const [draftedFor, setDraftedFor] = useState(qty);
  if (qty !== draftedFor) {
    setDraftedFor(qty);
    setQtyDraft(String(qty));
  }

  function setQty(next: number) {
    const value = clampQty(next, qty);
    setQtyDraft(String(value));
    onQty(value);
  }

  function commitDraft() {
    const parsed = Number.parseInt(qtyDraft, 10);
    setQty(Number.isNaN(parsed) ? qty : parsed);
  }

  return (
    <section className="sf-rb sf-rb--catalog">
      <div>
        <div className="sf-rb__panel" aria-label="Соберите букет из роз">
          <div className="sf-rb__step sf-rb__step--qty">
            <p className="sf-rb__label">Сколько роз</p>
            <div className="sf-rb__qty">
              <div className="sf-rb__chips" role="group" aria-label="Популярное количество">
                {ROSE_QTY_CHIPS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="sf-rb__chip"
                    aria-pressed={qty === value}
                    onClick={() => setQty(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
              <div className="sf-rb__stepper" role="group" aria-label="Своё количество">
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
                  value={qtyDraft}
                  onChange={(event) =>
                    setQtyDraft(event.target.value.replace(/\D/g, '').slice(0, 3))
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
            </div>
            <p className="sf-rb__note">
              {qty % 2 === 0
                ? 'В подарок обычно дарят нечётное количество'
                : `Своё число — от ${MIN_STEM_LINE_QUANTITY} до ${MAX_STEM_LINE_QUANTITY}`}
            </p>
          </div>
        </div>

        <div className="sf-rb__summary" aria-live="polite">
          <p>
            {budgetLabel
              ? `Бюджет «${budgetLabel}» — считаем букет из ${rosesLabel(qty)}`
              : `Цены за ${rosesLabel(qty)} — оформление уже в итоге`}
          </p>
        </div>

        {items.length === 0 ? (
          <NoMatchState
            compact
            actions={
              <>
                {budgetHint != null ? (
                  <button
                    type="button"
                    className="sf-btn sf-btn--primary"
                    onClick={() => setQty(budgetHint)}
                  >
                    Собрать {rosesLabel(budgetHint)}
                  </button>
                ) : null}
                <Link href={clearBudgetHref} className="sf-btn sf-btn--outline" scroll={false}>
                  Показать все розы
                </Link>
              </>
            }
          />
        ) : (
          <ul className="sf-rb__grid">
            {items.map(({ product, quote }, index) => (
              <li key={product.id}>
                <RoseCard product={product} quote={quote} priority={index < 2} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function RoseCard({
  product,
  quote,
  priority,
}: {
  product: ProductListItemDto;
  quote: QuickQuote | null;
  priority: boolean;
}) {
  const addQuoted = useQuotedAddToCart();
  const href = productHref(product, quote);
  const name = product.name?.trim() || 'Роза';
  const percentOff = product.promotion?.percentOff ?? null;
  const wasUnit = product.promotion?.originalPrice.minMinor ?? null;
  const quickBuy = quote != null && canQuickBuy(product);

  function onBuy() {
    if (!quote) return;
    // Roses open «Оформление букета» first; the shelf choice is only a preselection.
    addQuoted(product, quote);
  }

  return (
    <article className="sf-rose">
      <Link href={href} className="sf-rose__media" aria-label={name}>
        {product.primaryImageUrl ? (
          <Image
            src={product.primaryImageUrl}
            alt={name}
            fill
            priority={priority}
            sizes="(max-width: 768px) 50vw, 25vw"
            className="object-cover"
          />
        ) : null}
        {percentOff != null ? <span className="sf-rose__badge">−{percentOff}%</span> : null}
      </Link>

      <div className="sf-rose__body">
        <h3 className="sf-rose__name">
          <Link href={href}>{name}</Link>
        </h3>

        {quote ? (
          <>
            <p className="sf-rose__unit">
              <strong>{money(quote.unitMinor)}</strong>
              <span>за ветку</span>
              {wasUnit && percentOff != null ? (
                <s className="sf-rose__was">{formatPriceFromMinor(wasUnit)}</s>
              ) : null}
            </p>

            <dl className="sf-rose__calc">
              <div>
                <dt>{rosesLabel(quote.qty)}</dt>
                <dd>{money(quote.flowersMinor)}</dd>
              </div>
              {quote.decorNames.length > 0 ? (
                <div>
                  <dt>{quote.decorNames.join(', ')}</dt>
                  <dd>+{money(quote.optionsTotalMinor)}</dd>
                </div>
              ) : quote.decorMissing ? (
                <div className="sf-rose__calc-muted">
                  <dt>Без оформления у этого сорта</dt>
                  <dd />
                </div>
              ) : null}
            </dl>

            <div className="sf-rose__total">
              <span>Итого</span>
              <strong>{money(quote.lineTotalMinor)}</strong>
            </div>
          </>
        ) : (
          <p className="sf-rose__unit">
            <span>Цена уточняется</span>
          </p>
        )}

        {quickBuy ? (
          <button type="button" className="sf-rose__buy" onClick={onBuy}>
            <CartGlyph className="sf-cart-glyph" />В корзину
          </button>
        ) : (
          <Link href={href} className="sf-rose__buy sf-rose__buy--ghost">
            Выбрать длину и оформление
          </Link>
        )}
      </div>
    </article>
  );
}
