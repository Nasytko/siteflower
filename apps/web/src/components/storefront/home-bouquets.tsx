'use client';

import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { type ProductListItemDto } from '@bouquet-one/contracts';
import {
  BUDGET_BANDS,
  budgetBandById,
  budgetOfProduct,
  budgetRangeOfBand,
  productInBudgetRange,
  type BudgetBandId,
} from '@/lib/catalog-budget';
import { trackEvent } from '@/lib/analytics';
import { NoMatchState } from './catalog-empty-state';
import { ProductCard } from './product-card';

type SortId = 'recommended' | 'newest' | 'price_asc' | 'price_desc';

const SORTS: Array<{ id: SortId; label: string }> = [
  { id: 'recommended', label: 'Рекомендуем' },
  { id: 'newest', label: 'Новинки' },
  { id: 'price_asc', label: 'Сначала дешевле' },
  { id: 'price_desc', label: 'Сначала дороже' },
];

function sortProducts(products: ProductListItemDto[], sort: SortId): ProductListItemDto[] {
  const list = [...products];
  if (sort === 'recommended') return list;
  if (sort === 'newest') {
    return list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }
  return list.sort((a, b) => {
    const left = budgetOfProduct(a) ?? 0n;
    const right = budgetOfProduct(b) ?? 0n;
    if (left === right) return a.name.localeCompare(b.name, 'ru');
    return sort === 'price_asc' ? (left < right ? -1 : 1) : left > right ? -1 : 1;
  });
}

/** Homepage bouquet shelf — same budget bands and same empty state as every catalog page. */
export function HomeBouquets({
  products,
  florist,
}: {
  products: ProductListItemDto[];
  florist?: ReactNode;
}) {
  const [bandId, setBandId] = useState<BudgetBandId | null>(null);
  const [sort, setSort] = useState<SortId>('recommended');
  const budget = budgetRangeOfBand(budgetBandById(bandId));

  function reset() {
    setBandId(null);
    setSort('recommended');
  }

  const visible = useMemo(() => {
    const filtered = products.filter((product) => productInBudgetRange(product, budget));
    return sortProducts(filtered, sort).slice(0, 8);
  }, [products, budget, sort]);

  const filtersActive = bandId != null || sort !== 'recommended';

  return (
    <div className="sf-hb">
      <div className="sf-hb__controls">
        <div className="sf-hb__group">
          <span className="sf-hb__label">Бюджет</span>
          <div className="sf-hb__chips" role="group" aria-label="Бюджет на букет">
            {BUDGET_BANDS.map((band) => {
              const active = bandId === band.id;
              return (
                <button
                  key={band.id}
                  type="button"
                  className="sf-hb__chip"
                  data-active={active ? 'true' : 'false'}
                  aria-pressed={active}
                  onClick={() => {
                    const next = active ? null : band.id;
                    setBandId(next);
                    trackEvent('select_filter', {
                      key: 'home_bouquet_budget',
                      value: next ?? 'all',
                    });
                  }}
                >
                  {band.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="sf-hb__group">
          <span className="sf-hb__label">Сортировка</span>
          <div className="sf-hb__chips" role="group" aria-label="Сортировка букетов">
            {SORTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="sf-hb__chip sf-hb__chip--soft"
                data-active={sort === item.id ? 'true' : 'false'}
                aria-pressed={sort === item.id}
                onClick={() => {
                  setSort(item.id);
                  trackEvent('select_filter', { key: 'home_bouquet_sort', value: item.id });
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {filtersActive ? (
          <button type="button" className="sf-plp-clear" onClick={reset}>
            <span className="sf-plp-clear__x" aria-hidden>
              ×
            </span>
            Сбросить
          </button>
        ) : null}
      </div>

      {visible.length > 0 ? (
        <ul className="sf-hb__grid" role="list">
          {visible.map((product, index) => (
            <li key={product.id} className="sf-hb__item">
              <ProductCard
                product={product}
                priority={index < 4}
                variant="compact"
                cta="full"
                sizes="(max-width: 767px) 46vw, (max-width: 1199px) 31vw, 280px"
              />
            </li>
          ))}
        </ul>
      ) : (
        <NoMatchState
          compact
          actions={
            <>
              {filtersActive ? (
                <button type="button" className="sf-btn sf-btn--primary" onClick={reset}>
                  Сбросить фильтры
                </button>
              ) : null}
              <Link href="/catalog/roses" className="sf-btn sf-btn--outline" scroll={false}>
                Собрать букет из роз
              </Link>
            </>
          }
        />
      )}

      {florist ? <div className="sf-hb__florist">{florist}</div> : null}
    </div>
  );
}
