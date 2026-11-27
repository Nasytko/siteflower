'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  HOME_BUDGET_BANDS,
  priceInBudgetBand,
  type HomeBudgetBandId,
  type ProductListItemDto,
} from '@bouquet-one/contracts';
import { pluralRu } from '@/lib/cart-labels';
import { ProductCard } from './product-card';
import { HomeSectionHead } from './home-section-head';

type Props = {
  title: string;
  subtitle?: string | null;
  viewAllHref: string;
  products: ProductListItemDto[];
};

type FacetOption = { slug: string; name: string };

const SHELF_LIMIT = 8;

function effectiveMinor(product: ProductListItemDto): bigint | null {
  const raw =
    product.defaultVariant?.priceMinor ??
    product.promotion?.salePrice.minMinor ??
    product.price?.minMinor ??
    null;
  if (raw == null) return null;
  try {
    return BigInt(raw);
  } catch {
    return null;
  }
}

function collectFacet(
  products: ProductListItemDto[],
  pick: (product: ProductListItemDto) => FacetOption[] | undefined,
): FacetOption[] {
  const map = new Map<string, FacetOption>();
  for (const product of products) {
    for (const item of pick(product) ?? []) {
      if (!map.has(item.slug)) map.set(item.slug, { slug: item.slug, name: item.name });
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

function FacetRow({
  label,
  allLabel,
  options,
  value,
  onChange,
}: {
  label: string;
  allLabel: string;
  options: FacetOption[];
  value: string;
  onChange: (next: string) => void;
}) {
  if (options.length === 0) return null;
  return (
    <div className="sf-rb__step sf-rb__step--wide">
      <p className="sf-rb__label">{label}</p>
      <div className="sf-rb__chips sf-rb__chips--scroll" role="group" aria-label={label}>
        <button
          type="button"
          className="sf-rb__chip"
          aria-pressed={value === 'all'}
          onClick={() => onChange('all')}
        >
          {allLabel}
        </button>
        {options.map((item) => (
          <button
            key={item.slug}
            type="button"
            className="sf-rb__chip"
            aria-pressed={value === item.slug}
            onClick={() => onChange(item.slug)}
          >
            {item.name}
          </button>
        ))}
      </div>
    </div>
  );
}

export function HomeBouquetsShelf({ title, subtitle, viewAllHref, products }: Props) {
  const [budget, setBudget] = useState<HomeBudgetBandId>('all');
  const [recipient, setRecipient] = useState<string>('all');
  const [occasion, setOccasion] = useState<string>('all');

  const recipients = useMemo(() => collectFacet(products, (p) => p.recipients), [products]);
  const occasions = useMemo(() => collectFacet(products, (p) => p.occasions), [products]);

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

  const filtersActive = budget !== 'all' || recipient !== 'all' || occasion !== 'all';

  function reset() {
    setBudget('all');
    setRecipient('all');
    setOccasion('all');
  }

  return (
    <section className="sf-home-shelf sf-rb">
      <div className="sf-container-wide">
        <HomeSectionHead title={title} href={viewAllHref} subtitle={subtitle} />

        <div className="sf-rb__panel sf-rb__panel--bouquets" aria-label="Подбор букета">
          <div className="sf-rb__step sf-rb__step--wide">
            <p className="sf-rb__label">Бюджет</p>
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
          </div>
          <FacetRow
            label="Кому"
            allLabel="Всем"
            options={recipients}
            value={recipient}
            onChange={setRecipient}
          />
          <FacetRow
            label="Повод"
            allLabel="Любой"
            options={occasions}
            value={occasion}
            onChange={setOccasion}
          />
        </div>

        <div className="sf-rb__summary" aria-live="polite">
          <p>
            {filtered.length > 0
              ? `Подобрали ${filtered.length} ${pluralRu(filtered.length, 'букет', 'букета', 'букетов')}`
              : 'Под этот подбор ничего не нашлось'}
          </p>
          {filtersActive ? (
            <button type="button" className="sf-rb__reset" onClick={reset}>
              Сбросить фильтры
            </button>
          ) : null}
        </div>

        {filtered.length === 0 ? (
          <div className="sf-rb__empty">
            <p>Попробуйте другой бюджет или повод — или посмотрите весь каталог.</p>
            <button type="button" className="sf-home-btn" onClick={reset}>
              Показать все букеты
            </button>
          </div>
        ) : (
          <ul className="sf-home-shelf__grid">
            {filtered.slice(0, SHELF_LIMIT).map((product, index) => (
              <li key={product.id}>
                <ProductCard product={product} priority={index < 2} variant="compact" cta="full" />
              </li>
            ))}
          </ul>
        )}

        {filtered.length > SHELF_LIMIT ? (
          <div className="sf-rb__more">
            <Link href={viewAllHref} className="sf-home-btn sf-home-btn--light">
              Все букеты <span aria-hidden>→</span>
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}
