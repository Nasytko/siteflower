'use client';

import Link from 'next/link';
import type {
  CatalogCategoryFilterPublicDto,
  CatalogFilterKey,
  CatalogListingKind,
  CompositionKind,
} from '@bouquet-one/contracts';
import {
  activeCatalogBudgetId,
  CATALOG_BUDGET_BANDS,
} from '@/lib/catalog-budget';
import {
  catalogCountLabel,
  katalogHasActiveFilters,
  katalogHref,
  taxonomyKatalogHref,
  toggleSlug,
  type KatalogSearchState,
  type TaxonomyLock,
} from '@/lib/katalog-search-params';
import { SORT_OPTIONS } from '@/lib/catalog-search-params';

/** Serializable taxonomy landing route — never pass functions across the RSC boundary. */
export type TaxonomyHrefRoute = {
  pathPrefix: '/komu' | '/povod' | '/k-prazdniku';
  taxonomySlug: string;
  lock: TaxonomyLock;
};

/** Keep only commercial top-bar facets; drop technical / noisy ones. */
const TOP_FACET_KEYS = new Set<CatalogFilterKey>([
  'flower_type',
  'occasion',
  'recipient',
  'promo',
]);

type Props = {
  categorySlug: string;
  state: KatalogSearchState;
  total: number;
  filters: CatalogCategoryFilterPublicDto[];
  listingKind?: CatalogListingKind | null;
  hideToolbar?: boolean;
  /** Taxonomy landings stay on /komu|/povod|/k-prazdniku (serializable). */
  taxonomyRoute?: TaxonomyHrefRoute;
  /** “Clear filters” target; defaults to clean category URL. */
  clearHref?: string;
  /** Facets locked by the page URL — hidden from the bar. */
  hiddenFilterKeys?: readonly CatalogFilterKey[];
  /** Treat these facets as non-user filters for the clear link. */
  ignoreActiveKeys?: readonly CatalogFilterKey[];
};

function hrefForState(
  categorySlug: string,
  state: KatalogSearchState,
  patch: Partial<KatalogSearchState> | undefined,
  taxonomyRoute?: TaxonomyHrefRoute,
): string {
  if (taxonomyRoute) {
    return taxonomyKatalogHref(
      taxonomyRoute.pathPrefix,
      taxonomyRoute.taxonomySlug,
      taxonomyRoute.lock,
      state,
      patch,
    );
  }
  return katalogHref(categorySlug, state, patch);
}

function slugListForKey(key: CatalogFilterKey, state: KatalogSearchState): string[] {
  switch (key) {
    case 'flower_type':
      return state.flowerTypes;
    case 'variety':
      return state.varieties;
    case 'origin':
      return state.origins;
    case 'occasion':
      return state.occasions;
    case 'recipient':
      return state.recipients;
    case 'composition_kind':
      return state.compositionKinds.map((k) =>
        k === 'MONO' ? 'mono' : k === 'MIXED' ? 'mixed' : 'unknown',
      );
    default:
      return [];
  }
}

function patchForKey(
  key: CatalogFilterKey,
  state: KatalogSearchState,
  slug: string,
): Partial<KatalogSearchState> {
  switch (key) {
    case 'flower_type':
      return { flowerTypes: toggleSlug(state.flowerTypes, slug) };
    case 'variety':
      return { varieties: toggleSlug(state.varieties, slug) };
    case 'origin':
      return { origins: toggleSlug(state.origins, slug) };
    case 'occasion':
      return { occasions: toggleSlug(state.occasions, slug) };
    case 'recipient':
      return { recipients: toggleSlug(state.recipients, slug) };
    case 'composition_kind': {
      const kind: CompositionKind | null =
        slug === 'mono' || slug === 'MONO'
          ? 'MONO'
          : slug === 'mixed' || slug === 'MIXED'
            ? 'MIXED'
            : null;
      if (!kind) return {};
      const next: CompositionKind[] = state.compositionKinds.includes(kind)
        ? state.compositionKinds.filter((item) => item !== kind)
        : [...state.compositionKinds, kind];
      return { compositionKinds: next };
    }
    case 'stem_height':
      return { height: state.height === slug ? null : (slug as KatalogSearchState['height']) };
    case 'promo':
      return { promo: !state.promo };
    default:
      return {};
  }
}

/**
 * Top filter bar: budget chips → promo → commercial facets → clear.
 * Technical facets (origin, variety, height, composition) are omitted.
 */
export function KatalogFiltersPanel({
  categorySlug,
  state,
  total,
  filters,
  listingKind = null,
  hideToolbar = false,
  taxonomyRoute,
  clearHref: clearHrefProp,
  hiddenFilterKeys = [],
  ignoreActiveKeys = [],
}: Props) {
  const hrefOf = (patch?: Partial<KatalogSearchState>) =>
    hrefForState(categorySlug, state, patch, taxonomyRoute);
  const hidden = new Set(hiddenFilterKeys);
  const ignore = new Set(ignoreActiveKeys);
  const clearProbe: KatalogSearchState = {
    ...state,
    flowerTypes: ignore.has('flower_type') ? [] : state.flowerTypes,
    varieties: ignore.has('variety') ? [] : state.varieties,
    compositionKinds: ignore.has('composition_kind') ? [] : state.compositionKinds,
    height: ignore.has('stem_height') ? null : state.height,
    origins: ignore.has('origin') ? [] : state.origins,
    occasions: ignore.has('occasion') ? [] : state.occasions,
    recipients: ignore.has('recipient') ? [] : state.recipients,
    promo: ignore.has('promo') ? false : state.promo,
    minPriceMinor: ignore.has('price') ? undefined : state.minPriceMinor,
    maxPriceMinor: ignore.has('price') ? undefined : state.maxPriceMinor,
  };
  const hasFilters = katalogHasActiveFilters(clearProbe);
  const clearHref = clearHrefProp ?? `/catalog/${encodeURIComponent(categorySlug)}`;

  const showBudget = !hidden.has('price');
  const activeBudget = activeCatalogBudgetId(state);
  const promoFilter = hidden.has('promo')
    ? undefined
    : filters.find((f) => f.key === 'promo' && TOP_FACET_KEYS.has(f.key));
  const facetFilters = filters.filter(
    (f) =>
      TOP_FACET_KEYS.has(f.key) &&
      f.key !== 'promo' &&
      !hidden.has(f.key) &&
      f.options.length > 0,
  );

  return (
    <div className="sf-plp-filters">
      {hideToolbar ? null : (
        <div className="sf-catalog-toolbar">
          <p className="sf-catalog-toolbar__count">{catalogCountLabel(total, listingKind)}</p>
          <div className="sf-catalog-toolbar__sort">
            <span className="sf-catalog-toolbar__sort-label">Сортировать по:</span>
            {SORT_OPTIONS.map((option) => (
              <Link
                key={option.value}
                href={hrefOf({ sort: option.value })}
                className="sf-sort-link"
                data-active={state.sort === option.value ? 'true' : 'false'}
                scroll={false}
              >
                {option.label}
              </Link>
            ))}
          </div>
        </div>
      )}

      {showBudget ? (
        <div className="sf-plp-filters__group">
          <p className="sf-plp-filters__label">Бюджет</p>
          <div className="sf-plp-filters__chips" role="list">
            {CATALOG_BUDGET_BANDS.map((band) => {
              const active = activeBudget === band.id;
              const href = active
                ? hrefOf({ minPriceMinor: undefined, maxPriceMinor: undefined })
                : hrefOf({
                    minPriceMinor: band.minPriceMinor,
                    maxPriceMinor: band.maxPriceMinor,
                  });
              return (
                <Link
                  key={band.id}
                  href={href}
                  className="sf-plp-chip"
                  data-active={active ? 'true' : 'false'}
                  role="listitem"
                  scroll={false}
                >
                  {band.label}
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}

      {promoFilter || facetFilters.length > 0 ? (
        <div className="sf-plp-filters__group">
          <p className="sf-plp-filters__label">Подбор</p>
          <div className="sf-plp-filters__chips" role="list">
            {promoFilter ? (
              <Link
                href={hrefOf({ promo: !state.promo })}
                className="sf-plp-chip"
                data-active={state.promo ? 'true' : 'false'}
                role="listitem"
                scroll={false}
              >
                {promoFilter.label}
              </Link>
            ) : null}
            {facetFilters.map((filter) => {
              const selected = slugListForKey(filter.key, state);
              return filter.options.map((option) => {
                const active = selected.includes(option.slug);
                return (
                  <Link
                    key={`${filter.key}:${option.slug}`}
                    href={hrefOf(patchForKey(filter.key, state, option.slug))}
                    className="sf-plp-chip"
                    data-active={active ? 'true' : 'false'}
                    role="listitem"
                    scroll={false}
                    title={filter.label}
                  >
                    {option.name}
                  </Link>
                );
              });
            })}
          </div>
        </div>
      ) : null}

      {hasFilters ? (
        <div className="sf-plp-filters__clear-row">
          <Link href={clearHref} className="sf-plp-filters__clear" scroll={false}>
            Сбросить фильтры
          </Link>
        </div>
      ) : null}
    </div>
  );
}

/** Main-column toolbar: count + sort links. */
export function KatalogToolbar({
  categorySlug,
  state,
  total,
  listingKind = null,
  taxonomyRoute,
}: {
  categorySlug: string;
  state: KatalogSearchState;
  total: number;
  listingKind?: CatalogListingKind | null;
  taxonomyRoute?: TaxonomyHrefRoute;
}) {
  const hrefOf = (patch?: Partial<KatalogSearchState>) =>
    hrefForState(categorySlug, state, patch, taxonomyRoute);

  return (
    <div className="sf-catalog-toolbar">
      <p className="sf-catalog-toolbar__count">{catalogCountLabel(total, listingKind)}</p>
      <div className="sf-catalog-toolbar__sort">
        <span className="sf-catalog-toolbar__sort-label">Сортировать по:</span>
        {SORT_OPTIONS.map((option) => (
          <Link
            key={option.value}
            href={hrefOf({ sort: option.value })}
            className="sf-sort-link"
            data-active={state.sort === option.value ? 'true' : 'false'}
            scroll={false}
          >
            {option.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
