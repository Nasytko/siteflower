'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { type ProductListItemDto } from '@bouquet-one/contracts';
import { trackEvent } from '@/lib/analytics';
import { ProductCard } from './product-card';

const BUDGET_BANDS = [
  { id: 'all', label: '\u0412\u0441\u0435', min: null, max: null },
  { id: 'lt50', label: '\u0414\u043e 50 BYN', min: null, max: 5000n },
  { id: '50-100', label: '50-100 BYN', min: 5000n, max: 10000n },
  { id: '100-200', label: '100-200 BYN', min: 10000n, max: 20000n },
  { id: 'gte200', label: '\u041e\u0442 200 BYN', min: 20000n, max: null },
] as const;

type BudgetBandId = (typeof BUDGET_BANDS)[number]['id'];
type SortId = 'recommended' | 'newest' | 'price_asc' | 'price_desc';

const SORTS: Array<{ id: SortId; label: string }> = [
  { id: 'recommended', label: '\u0420\u0435\u043a\u043e\u043c\u0435\u043d\u0434\u0443\u0435\u043c' },
  { id: 'newest', label: '\u041d\u043e\u0432\u0438\u043d\u043a\u0438' },
  { id: 'price_asc', label: '\u0421\u043d\u0430\u0447\u0430\u043b\u0430 \u0434\u0435\u0448\u0435\u0432\u043b\u0435' },
  { id: 'price_desc', label: '\u0421\u043d\u0430\u0447\u0430\u043b\u0430 \u0434\u043e\u0440\u043e\u0436\u0435' },
];

function currentPriceMinor(product: ProductListItemDto): bigint | null {
  const raw = product.promotion?.salePrice.minMinor ?? product.price?.minMinor ?? null;
  if (!raw) return null;
  try {
    return BigInt(raw);
  } catch {
    return null;
  }
}

function inBudget(product: ProductListItemDto, bandId: BudgetBandId): boolean {
  if (bandId === 'all') return true;
  const price = currentPriceMinor(product);
  if (price == null) return false;
  const band = BUDGET_BANDS.find((item) => item.id === bandId);
  if (!band) return true;
  if (band.min !== null && price < band.min) return false;
  if (band.max !== null && price >= band.max) return false;
  return true;
}

function sortProducts(products: ProductListItemDto[], sort: SortId): ProductListItemDto[] {
  const list = [...products];
  if (sort === 'recommended') return list;
  if (sort === 'newest') {
    return list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }
  return list.sort((a, b) => {
    const left = currentPriceMinor(a) ?? 0n;
    const right = currentPriceMinor(b) ?? 0n;
    if (left === right) return a.name.localeCompare(b.name, 'ru');
    return sort === 'price_asc' ? (left < right ? -1 : 1) : left > right ? -1 : 1;
  });
}

export function HomeBouquets({
  products,
  florist,
}: {
  products: ProductListItemDto[];
  florist?: ReactNode;
}) {
  const [budget, setBudget] = useState<BudgetBandId>('all');
  const [sort, setSort] = useState<SortId>('recommended');

  const visible = useMemo(() => {
    const filtered = products.filter((product) => inBudget(product, budget));
    return sortProducts(filtered, sort).slice(0, 8);
  }, [products, budget, sort]);

  const filtersActive = budget !== 'all' || sort !== 'recommended';

  return (
    <div className="sf-hb">
      <div className="sf-hb__controls">
        <div className="sf-hb__group">
          <span className="sf-hb__label">{'\u0411\u044e\u0434\u0436\u0435\u0442'}</span>
          <div className="sf-hb__chips" role="group" aria-label={'\u0424\u0438\u043b\u044c\u0442\u0440 \u0431\u044e\u0434\u0436\u0435\u0442\u0430'}>
            {BUDGET_BANDS.map((band) => (
              <button
                key={band.id}
                type="button"
                className="sf-hb__chip"
                data-active={budget === band.id ? 'true' : 'false'}
                onClick={() => {
                  setBudget(band.id);
                  trackEvent('select_filter', { key: 'home_bouquet_budget', value: band.id });
                }}
              >
                {band.label}
              </button>
            ))}
          </div>
        </div>

        <div className="sf-hb__group">
          <span className="sf-hb__label">{'\u0421\u043e\u0440\u0442\u0438\u0440\u043e\u0432\u043a\u0430'}</span>
          <div className="sf-hb__chips" role="group" aria-label={'\u0421\u043e\u0440\u0442\u0438\u0440\u043e\u0432\u043a\u0430 \u0431\u0443\u043a\u0435\u0442\u043e\u0432'}>
            {SORTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="sf-hb__chip sf-hb__chip--soft"
                data-active={sort === item.id ? 'true' : 'false'}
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
        <div className="sf-hb__empty">
          <p className="sf-hb__empty-title">
            {'\u041f\u043e \u044d\u0442\u0438\u043c \u0444\u0438\u043b\u044c\u0442\u0440\u0430\u043c \u0431\u0443\u043a\u0435\u0442\u043e\u0432 \u043f\u043e\u043a\u0430 \u043d\u0435\u0442'}
          </p>
          <p className="sf-hb__empty-text">
            {
              '\u041f\u043e\u043f\u0440\u043e\u0431\u0443\u0439\u0442\u0435 \u0434\u0440\u0443\u0433\u043e\u0439 \u0431\u044e\u0434\u0436\u0435\u0442, \u043f\u043e\u0441\u043c\u043e\u0442\u0440\u0438\u0442\u0435 \u0440\u043e\u0437\u044b \u0438\u043b\u0438 \u043d\u0430\u043f\u0438\u0448\u0438\u0442\u0435 \u0444\u043b\u043e\u0440\u0438\u0441\u0442\u0443 \u0437\u0430 \u043f\u043e\u0434\u0431\u043e\u0440\u043e\u043c.'
            }
          </p>
          {filtersActive ? (
            <button
              type="button"
              className="sf-btn sf-btn--outline sf-btn--sm"
              onClick={() => {
                setBudget('all');
                setSort('recommended');
              }}
            >
              {'\u0421\u0431\u0440\u043e\u0441\u0438\u0442\u044c \u0444\u0438\u043b\u044c\u0442\u0440\u044b'}
            </button>
          ) : null}
        </div>
      )}

      {florist ? <div className="sf-hb__florist">{florist}</div> : null}
    </div>
  );
}
