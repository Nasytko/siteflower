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

export type RosePackagingOption = {
  id: string;
  label: string;
  priceMinorDelta?: string | null;
};

type Props = {
  products: ProductListItemDto[];
  packagingOptions?: RosePackagingOption[];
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

function packagingHref(base: string, packagingId: string | null): string {
  if (!packagingId) return base;
  const join = base.includes('?') ? '&' : '?';
  return `${base}${join}opt=${encodeURIComponent(packagingId)}`;
}

/**
 * Primary UX for /catalog/roses: qty + budget (+ optional packaging/recipient),
 * then a filtered STEM grid with totals recalculated for the chosen stem count.
 */
export function RosesCatalogConfigurator({ products, packagingOptions = [] }: Props) {
  const [qty, setQty] = useState<(typeof ROSE_QTY_CHIPS)[number]>(ROSE_QTY_CHIPS[1] ?? 15);
  const [budget, setBudget] = useState<HomeBudgetBandId>('all');
  const [packagingId, setPackagingId] = useState<string | null>(null);
  const [recipient, setRecipient] = useState<string | 'all'>('all');

  const recipients = useMemo(() => {
    const map = new Map<string, RecipientOption>();
    for (const product of products) {
      for (const item of product.recipients ?? []) {
        if (!map.has(item.slug)) map.set(item.slug, { slug: item.slug, name: item.name });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [products]);

  const packagingDelta = useMemo(() => {
    if (!packagingId) return 0n;
    const option = packagingOptions.find((row) => row.id === packagingId);
    if (!option?.priceMinorDelta) return 0n;
    try {
      return BigInt(option.priceMinorDelta);
    } catch {
      return 0n;
    }
  }, [packagingId, packagingOptions]);

  const filtered = useMemo(() => {
    return products.filter((product) => {
      if (product.productKind !== 'STEM') return false;
      if (recipient !== 'all') {
        if (!(product.recipients ?? []).some((item) => item.slug === recipient)) return false;
      }
      const unit = unitMinor(product);
      if (unit == null) return budget === 'all';
      const total = unit * BigInt(qty) + packagingDelta;
      return priceInBudgetBand(total, budget);
    });
  }, [products, recipient, budget, qty, packagingDelta]);

  return (
    <div className="sf-roses-config-wrap">
      <div className="sf-roses-config" aria-label="Подбор роз">
        <p className="sf-roses-config__title">Соберите букет из роз</p>
        <p className="sf-roses-config__hint">
          Выберите количество, бюджет и при желании упаковку — ниже останутся подходящие сорта.
        </p>

        <div className="sf-home-filters">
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

          {packagingOptions.length > 0 ? (
            <div className="sf-home-filters__row">
              <p className="sf-home-filters__label">Упаковка</p>
              <button
                type="button"
                className="sf-home-filters__chip"
                aria-pressed={packagingId == null}
                onClick={() => setPackagingId(null)}
              >
                Без выбора
              </button>
              {packagingOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="sf-home-filters__chip"
                  aria-pressed={packagingId === option.id}
                  onClick={() => setPackagingId(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          ) : null}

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
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="sf-body text-muted">По выбранному подбору роз не найдено.</p>
      ) : (
        <ul className="sf-home-shelf__grid">
          {filtered.map((product) => {
            const unit = unitMinor(product);
            const total = unit != null ? unit * BigInt(qty) + packagingDelta : null;
            const unitLabel = unit != null ? formatPriceFromMinor(unit.toString()) : null;
            const totalLabel = total != null ? formatPriceFromMinor(total.toString()) : null;
            const href = packagingHref(`/products/${product.slug}?qty=${qty}`, packagingId);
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
                    {unitLabel ? <p className="sf-rose-card__price">{unitLabel} / стебель</p> : null}
                    {totalLabel ? (
                      <p className="sf-rose-card__total">
                        {qty} шт — {totalLabel}
                      </p>
                    ) : null}
                    <Link href={href} className="sf-home-btn sf-rose-card__cta">
                      К товару
                    </Link>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
