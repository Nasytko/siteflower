'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  HOME_BUDGET_BANDS,
  MAX_STEM_LINE_QUANTITY,
  ROSE_QTY_CHIPS,
  formatPriceFromMinor,
  priceInBudgetBand,
  type HomeBudgetBandId,
  type ProductListItemDto,
} from '@bouquet-one/contracts';
import { trackEvent } from '@/lib/analytics';
import { pluralRu } from '@/lib/cart-labels';
import {
  DECOR_LABELS,
  addQuoteToCart,
  availableDecorKinds,
  canQuickBuy,
  defaultDecorKind,
  maxQtyUnderBudget,
  productHref,
  quoteQuickBuy,
  type DecorKind,
  type QuickQuote,
} from '@/lib/quick-buy';
import { useCartAddedDialog } from './cart-added-dialog';
import { HomeSectionHead } from './home-section-head';

type Props = {
  products: ProductListItemDto[];
  /** `home` — titled shelf with a card limit; `catalog` — full roses page. */
  variant?: 'home' | 'catalog';
  title?: string;
  subtitle?: string | null;
  viewAllHref?: string;
  limit?: number;
};

type FacetOption = { slug: string; name: string };

const DEFAULT_QTY = 15;

const DECOR_SUMMARY: Record<DecorKind, string> = {
  ribbon: 'с лентой',
  wrap: 'в упаковке',
  none: 'без оформления',
};

function rosesLabel(n: number): string {
  return `${n} ${pluralRu(n, 'роза', 'розы', 'роз')}`;
}

function money(minor: bigint): string {
  return formatPriceFromMinor(minor.toString());
}

function clampQty(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_QTY;
  return Math.min(MAX_STEM_LINE_QUANTITY, Math.max(1, Math.trunc(n)));
}

export function RoseBouquetBuilder({
  products,
  variant = 'home',
  title = 'Розы',
  subtitle = null,
  viewAllHref = '/catalog/roses',
  limit,
}: Props) {
  const stems = useMemo(
    () => products.filter((product) => product.productKind === 'STEM'),
    [products],
  );
  const decorKinds = useMemo(() => availableDecorKinds(stems), [stems]);

  const [qty, setQtyState] = useState(DEFAULT_QTY);
  const [qtyDraft, setQtyDraft] = useState(String(DEFAULT_QTY));
  const [decor, setDecor] = useState<DecorKind>(() => defaultDecorKind(decorKinds));
  const [budget, setBudget] = useState<HomeBudgetBandId>('all');
  const [recipient, setRecipient] = useState<string>('all');

  function setQty(next: number) {
    const value = clampQty(next);
    setQtyState(value);
    setQtyDraft(String(value));
  }

  function commitDraft() {
    const parsed = Number.parseInt(qtyDraft, 10);
    setQty(Number.isNaN(parsed) ? qty : parsed);
  }

  const recipients = useMemo(() => {
    const map = new Map<string, FacetOption>();
    for (const product of stems) {
      for (const item of product.recipients ?? []) {
        if (!map.has(item.slug)) map.set(item.slug, { slug: item.slug, name: item.name });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [stems]);

  const quoted = useMemo(
    () =>
      stems
        .filter(
          (product) =>
            recipient === 'all' ||
            (product.recipients ?? []).some((item) => item.slug === recipient),
        )
        .map((product) => ({ product, quote: quoteQuickBuy(product, qty, decor) })),
    [stems, recipient, qty, decor],
  );

  const visible = useMemo(
    () =>
      quoted.filter(({ quote }) =>
        quote ? priceInBudgetBand(quote.lineTotalMinor, budget) : budget === 'all',
      ),
    [quoted, budget],
  );

  const budgetHint = useMemo(() => {
    if (visible.length > 0 || budget === 'all') return null;
    const band = HOME_BUDGET_BANDS.find((row) => row.id === budget);
    if (!band || band.maxMinor == null) return null;
    let best = 0;
    for (const { product } of quoted) {
      best = Math.max(best, maxQtyUnderBudget(product, decor, BigInt(band.maxMinor)));
    }
    return best > 0 ? { qty: best, label: band.label } : null;
  }, [visible.length, budget, quoted, decor]);

  const shown = limit ? visible.slice(0, limit) : visible;
  const filtersActive = budget !== 'all' || recipient !== 'all';
  const decorSummary = DECOR_SUMMARY[decor];

  if (stems.length === 0) return null;

  return (
    <section className={variant === 'home' ? 'sf-home-shelf sf-rb' : 'sf-rb sf-rb--catalog'}>
      <div className={variant === 'home' ? 'sf-container-wide' : undefined}>
        {variant === 'home' ? (
          <HomeSectionHead title={title} href={viewAllHref} subtitle={subtitle} />
        ) : null}

        <div className="sf-rb__panel" aria-label="Соберите букет из роз">
          <div className="sf-rb__step sf-rb__step--qty">
            <p className="sf-rb__label">
              <span className="sf-rb__num" aria-hidden>
                1
              </span>
              Сколько роз
            </p>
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
                  disabled={qty <= 1}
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
                  onChange={(event) => setQtyDraft(event.target.value.replace(/\D/g, '').slice(0, 3))}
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
                : `Своё число — от 1 до ${MAX_STEM_LINE_QUANTITY}`}
            </p>
          </div>

          <div className="sf-rb__step">
            <p className="sf-rb__label">
              <span className="sf-rb__num" aria-hidden>
                2
              </span>
              Оформление
            </p>
            <div className="sf-rb__segment" role="group" aria-label="Оформление букета">
              {decorKinds.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className="sf-rb__seg"
                  aria-pressed={decor === kind}
                  onClick={() => setDecor(kind)}
                >
                  {DECOR_LABELS[kind]}
                </button>
              ))}
            </div>
            <p className="sf-rb__note">Цена оформления уже в итоге</p>
          </div>

          <div className="sf-rb__step sf-rb__step--wide">
            <p className="sf-rb__label">
              <span className="sf-rb__num" aria-hidden>
                3
              </span>
              Бюджет на букет
            </p>
            <div className="sf-rb__chips sf-rb__chips--scroll" role="group" aria-label="Бюджет">
              {HOME_BUDGET_BANDS.map((band) => (
                <button
                  key={band.id}
                  type="button"
                  className="sf-rb__chip"
                  aria-pressed={budget === band.id}
                  onClick={() => setBudget(band.id)}
                >
                  {band.label}
                </button>
              ))}
            </div>
            {recipients.length > 0 ? (
              <div className="sf-rb__chips sf-rb__chips--scroll sf-rb__chips--soft" role="group" aria-label="Кому">
                <button
                  type="button"
                  className="sf-rb__chip"
                  aria-pressed={recipient === 'all'}
                  onClick={() => setRecipient('all')}
                >
                  Всем
                </button>
                {recipients.map((item) => (
                  <button
                    key={item.slug}
                    type="button"
                    className="sf-rb__chip"
                    aria-pressed={recipient === item.slug}
                    onClick={() => setRecipient(item.slug)}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className="sf-rb__summary" aria-live="polite">
          <p>
            {visible.length > 0
              ? `Цены за ${rosesLabel(qty)} ${decorSummary}`
              : 'Под этот подбор ничего не нашлось'}
          </p>
          {filtersActive ? (
            <button
              type="button"
              className="sf-rb__reset"
              onClick={() => {
                setBudget('all');
                setRecipient('all');
              }}
            >
              Сбросить фильтры
            </button>
          ) : null}
        </div>

        {shown.length === 0 ? (
          <div className="sf-rb__empty">
            {budgetHint ? (
              <>
                <p>
                  В бюджет «{budgetHint.label}» помещается до {rosesLabel(budgetHint.qty)}.
                </p>
                <button
                  type="button"
                  className="sf-home-btn"
                  onClick={() => setQty(budgetHint.qty)}
                >
                  Собрать {rosesLabel(budgetHint.qty)}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="sf-home-btn"
                onClick={() => {
                  setBudget('all');
                  setRecipient('all');
                }}
              >
                Показать все розы
              </button>
            )}
          </div>
        ) : (
          <ul className="sf-rb__grid">
            {shown.map(({ product, quote }, index) => (
              <li key={product.id}>
                <RoseCard product={product} quote={quote} priority={index < 2} />
              </li>
            ))}
          </ul>
        )}

        {variant === 'home' && visible.length > shown.length ? (
          <div className="sf-rb__more">
            <Link href={viewAllHref} className="sf-home-btn sf-home-btn--light">
              Все розы ({visible.length}) <span aria-hidden>→</span>
            </Link>
          </div>
        ) : null}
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
  const { showAdded } = useCartAddedDialog();
  const href = productHref(product, quote);
  const name = product.name?.trim() || 'Роза';
  const percentOff = product.promotion?.percentOff ?? null;
  const wasUnit = product.promotion?.originalPrice.minMinor ?? null;
  const quickBuy = quote != null && canQuickBuy(product);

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
            <CartGlyph />
            В корзину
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

export function CartGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="sf-cart-glyph" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path
        d="M6 7h15l-1.4 8.2a2 2 0 0 1-2 1.6H9.2a2 2 0 0 1-2-1.6L5.2 4H3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="20" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="17" cy="20" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}
