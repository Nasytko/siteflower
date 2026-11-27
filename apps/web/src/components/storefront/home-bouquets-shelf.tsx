'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  HOME_BUDGET_BANDS,
  priceInBudgetBand,
  type HomeBudgetBandId,
  type ProductListItemDto,
} from '@bouquet-one/contracts';
import { ProductCard } from './product-card';
import { HomeSectionHead } from './home-section-head';

type Props = {
  title: string;
  subtitle?: string | null;
  viewAllHref: string;
  products: ProductListItemDto[];
};

type FacetOption = { slug: string; name: string };

function effectiveMinor(product: ProductListItemDto): bigint | null {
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

function canQuickAdd(product: ProductListItemDto): boolean {
  return (
    product.availability === 'AVAILABLE' &&
    product.defaultVariant != null &&
    (product.activeVariantCount ?? 1) === 1 &&
    product.requiresOptionChoice !== true
  );
}

export function HomeBouquetsShelf({ title, subtitle, viewAllHref, products }: Props) {
  const [budget, setBudget] = useState<HomeBudgetBandId>('all');
  const [recipient, setRecipient] = useState<string | 'all'>('all');
  const [occasion, setOccasion] = useState<string | 'all'>('all');

  const recipients = useMemo(() => {
    const map = new Map<string, FacetOption>();
    for (const product of products) {
      for (const item of product.recipients ?? []) {
        if (!map.has(item.slug)) map.set(item.slug, { slug: item.slug, name: item.name });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [products]);

  const occasions = useMemo(() => {
    const map = new Map<string, FacetOption>();
    for (const product of products) {
      for (const item of product.occasions ?? []) {
        if (!map.has(item.slug)) map.set(item.slug, { slug: item.slug, name: item.name });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [products]);

  const filtered = useMemo(() => {
    return products.filter((product) => {
      if (recipient !== 'all') {
        if (!(product.recipients ?? []).some((item) => item.slug === recipient)) return false;
      }
      if (occasion !== 'all') {
        if (!(product.occasions ?? []).some((item) => item.slug === occasion)) return false;
      }
      const price = effectiveMinor(product);
      if (price == null) return budget === 'all';
      return priceInBudgetBand(price, budget);
    });
  }, [products, recipient, occasion, budget]);

  return (
    <section className="sf-home-shelf">
      <div className="sf-container-wide">
        <HomeSectionHead title={title} href={viewAllHref} subtitle={subtitle} />

        <div className="sf-home-filters" aria-label="Фильтры букетов">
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

          {occasions.length > 0 ? (
            <div className="sf-home-filters__row">
              <p className="sf-home-filters__label">Повод</p>
              <button
                type="button"
                className="sf-home-filters__chip"
                aria-pressed={occasion === 'all'}
                onClick={() => setOccasion('all')}
              >
                Все
              </button>
              {occasions.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  className="sf-home-filters__chip"
                  aria-pressed={occasion === item.slug}
                  onClick={() => setOccasion(item.slug)}
                >
                  {item.name}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {filtered.length === 0 ? (
          <p className="sf-home-shelf__empty">
            Нет букетов под выбранный подбор.{' '}
            <Link href={viewAllHref} className="sf-link">
              Смотреть все букеты
            </Link>
          </p>
        ) : (
          <ul className="sf-home-shelf__grid">
            {filtered.slice(0, 8).map((product, index) => (
              <li key={product.id}>
                <ProductCard
                  product={
                    canQuickAdd(product)
                      ? product
                      : {
                          ...product,
                          // Force PDP path when options/variants need a choice.
                          defaultVariant: null,
                        }
                  }
                  priority={index < 2}
                  variant="compact"
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
