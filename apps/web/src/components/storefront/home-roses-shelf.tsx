'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  HOME_BUDGET_BANDS,
  ROSE_QTY_CHIPS,
  formatPriceFromMinor,
  priceInBudgetBand,
  type HomeBudgetBandId,
  type ProductListItemDto,
} from '@bouquet-one/contracts';
import { HomeSectionHead } from './home-section-head';

type Props = {
  title: string;
  subtitle?: string | null;
  viewAllHref: string;
  products: ProductListItemDto[];
};

type RecipientOption = { slug: string; name: string };

function unitMinor(product: ProductListItemDto): bigint | null {
  const raw =
    product.promotion?.salePrice.minMinor ??
    product.price?.minMinor ??
    product.defaultVariant?.priceMinor ??
    null;
  if (raw == null) return null;
  try {
    return BigInt(raw);
  } catch {
    return null;
  }
}

export function HomeRosesShelf({ title, subtitle, viewAllHref, products }: Props) {
  const [qty, setQty] = useState<(typeof ROSE_QTY_CHIPS)[number]>(ROSE_QTY_CHIPS[1] ?? 15);
  const [recipient, setRecipient] = useState<string | 'all'>('all');
  const [budget, setBudget] = useState<HomeBudgetBandId>('all');

  const recipients = useMemo(() => {
    const map = new Map<string, RecipientOption>();
    for (const product of products) {
      for (const item of product.recipients ?? []) {
        if (!map.has(item.slug)) map.set(item.slug, { slug: item.slug, name: item.name });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [products]);

  const filtered = useMemo(() => {
    return products.filter((product) => {
      if (recipient !== 'all') {
        const hit = (product.recipients ?? []).some((item) => item.slug === recipient);
        if (!hit) return false;
      }
      const unit = unitMinor(product);
      if (unit == null) return budget === 'all';
      const total = unit * BigInt(qty);
      return priceInBudgetBand(total, budget);
    });
  }, [products, recipient, budget, qty]);

  return (
    <section className="sf-home-shelf">
      <div className="sf-container-wide">
        <HomeSectionHead title={title} href={viewAllHref} subtitle={subtitle} />

        <div className="sf-home-filters" aria-label="Фильтры роз">
          <div className="sf-home-filters__row">
            <p className="sf-home-filters__label">Стеблей</p>
            {ROSE_QTY_CHIPS.map((value) => (
              <button
                key={value}
                type="button"
                className="sf-home-filters__chip"
                aria-pressed={qty === value}
                onClick={() => setQty(value)}
              >
                {value}
              </button>
            ))}
          </div>

          {recipients.length > 0 ? (
            <div className="sf-home-filters__row">
              <p className="sf-home-filters__label">Кому</p>
              <button
                type="button"
                className="sf-home-filters__chip"
                aria-pressed={recipient === 'all'}
                onClick={() => setRecipient('all')}
              >
                Все
              </button>
              {recipients.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  className="sf-home-filters__chip"
                  aria-pressed={recipient === item.slug}
                  onClick={() => setRecipient(item.slug)}
                >
                  {item.name}
                </button>
              ))}
            </div>
          ) : null}

          <div className="sf-home-filters__row">
            <p className="sf-home-filters__label">Бюджет</p>
            {HOME_BUDGET_BANDS.map((band) => (
              <button
                key={band.id}
                type="button"
                className="sf-home-filters__chip"
                aria-pressed={budget === band.id}
                onClick={() => setBudget(band.id)}
              >
                {band.label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="sf-home-shelf__empty">
            Нет роз под выбранный подбор.{' '}
            <Link href={viewAllHref} className="sf-link">
              Смотреть весь каталог роз
            </Link>
          </p>
        ) : (
          <ul className="sf-home-shelf__grid">
            {filtered.slice(0, 8).map((product) => {
              const unit = unitMinor(product);
              const total = unit != null ? unit * BigInt(qty) : null;
              const unitLabel = unit != null ? formatPriceFromMinor(unit.toString()) : null;
              const totalLabel = total != null ? formatPriceFromMinor(total.toString()) : null;
              const href = `/products/${product.slug}?qty=${qty}`;
              return (
                <li key={product.id}>
                  <article className="sf-rose-card">
                    <Link href={href} className="sf-rose-card__media" aria-label={product.name}>
                      {product.primaryImageUrl ? (
                        <Image
                          src={product.primaryImageUrl}
                          alt=""
                          fill
                          sizes="(max-width: 768px) 50vw, 25vw"
                          className="object-cover"
                        />
                      ) : null}
                    </Link>
                    <div className="sf-rose-card__body">
                      <h3 className="sf-rose-card__name">
                        <Link href={href}>{product.name}</Link>
                      </h3>
                      {unitLabel ? (
                        <p className="sf-rose-card__price">{unitLabel} / стебель</p>
                      ) : null}
                      {totalLabel ? (
                        <p className="sf-rose-card__total">
                          {qty} шт — {totalLabel}
                        </p>
                      ) : null}
                      <Link href={href} className="sf-home-btn sf-rose-card__cta">
                        Выбрать
                      </Link>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
