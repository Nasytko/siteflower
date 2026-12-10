import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { CatalogEmptyState } from '@/components/storefront/catalog-empty-state';
import { CatalogPager } from '@/components/storefront/catalog-filters';
import { KatalogFiltersPanel } from '@/components/storefront/katalog-filters-panel';
import { ProductGrid } from '@/components/storefront/product-grid';
import { RoseCatalog } from '@/components/storefront/rose-catalog';
import { budgetRangeFromState, productInBudgetRange } from '@/lib/catalog-budget';
import {
  gateKatalogSearchState,
  katalogCanonicalPath,
  katalogHasActiveFilters,
  katalogHref,
  katalogIsFilteredOrSorted,
  katalogStateToListParams,
  parseKatalogSearchParams,
  type KatalogSearchState,
} from '@/lib/katalog-search-params';
import {
  type CatalogListParams,
  EMPTY_PRODUCT_PAGE,
  getCatalogCategory,
  getStorefrontSettings,
  listCatalogCategoryTree,
  listCategoryFilters,
  listProducts,
  PublicApiError,
} from '@/lib/public-api';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { telHref as toTelHref } from '@/lib/smart-nav';
import { categoryNavHref, findCategoryInTree } from '@/lib/storefront-nav';

const ROSES_SLUGS = new Set(['roses', 'rozy']);
/** Rose cards quote a price per stem count, so the builder wants every variety on one page. */
const ROSES_BUILDER_PAGE_SIZE = 48;

/**
 * Roses share the URL contract of every PLP (page, sort, facets); they only widen the page so
 * the builder can price each stem instead of silently hiding varieties past the first 24.
 *
 * Money is the one exception: `?min/?max` compares a *single variant price*, which for a stem is
 * one branch, so «От 250 BYN» would empty the shelf and take the builder with it. On a stem
 * catalog the band is a bouquet budget and the builder applies it to the quoted total, so the
 * server must return every variety regardless of it.
 */
function catalogListParams(slug: string, state: KatalogSearchState): CatalogListParams {
  const params = katalogStateToListParams(slug, state);
  if (!ROSES_SLUGS.has(slug)) return params;
  return {
    ...params,
    pageSize: ROSES_BUILDER_PAGE_SIZE,
    minPriceMinor: undefined,
    maxPriceMinor: undefined,
  };
}

/**
 * The API answers a few seconds late after a deploy, and one refused connection used to land as a
 * shelf of zero products behind a 200. A rejected parameter will not fix itself on the second try,
 * so only a transport failure or a 5xx/429 is retried; a real outage still reaches «Обновить».
 */
async function listShelf(params: CatalogListParams) {
  try {
    return await listProducts(params);
  } catch (error) {
    const status = error instanceof PublicApiError ? error.status : 0;
    if (status >= 400 && status < 500 && status !== 429) throw error;
    await new Promise((resolve) => setTimeout(resolve, 250));
    return listProducts(params);
  }
}

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}): Promise<Metadata> {
  const { slug } = await params;
  const raw = await searchParams;
  const rawState = parseKatalogSearchParams(raw);
  const enabledKeys = await listCategoryFilters(slug)
    .then((rows) => rows.map((row) => row.key))
    .catch(() => [] as const);
  const state = gateKatalogSearchState(rawState, enabledKeys);
  const filteredOrSorted = katalogIsFilteredOrSorted(state);
  const canonicalPath = katalogCanonicalPath(slug, state);

  try {
    const category = await getCatalogCategory(slug);
    const title = category.seoTitle?.trim() || category.name;
    const description =
      category.seoDescription?.trim() || `${category.name} — доставка цветов по Гродно.`;
    const pageSuffix = !filteredOrSorted && state.page > 1 ? ` — страница ${state.page}` : '';
    let noIndex = filteredOrSorted || category.noIndex;

    // Out-of-range clean pagination should not stay indexable.
    if (!noIndex && state.page > 1) {
      const listParams = catalogListParams(slug, state);
      const products = await listProducts(listParams).catch(() => EMPTY_PRODUCT_PAGE);
      const totalPages =
        products.pageSize > 0 ? Math.max(1, Math.ceil(products.total / products.pageSize)) : 1;
      if (state.page > totalPages || products.items.length === 0) {
        noIndex = true;
      }
    }

    return buildPageMetadata({
      title: filteredOrSorted ? `${title} — подборка` : `${title}${pageSuffix}`,
      description,
      path: canonicalPath,
      noIndex,
    });
  } catch {
    return buildPageMetadata({
      title: 'Каталог',
      description: 'Категория каталога',
      path: `/catalog/${slug}`,
      noIndex: true,
    });
  }
}

export default async function KatalogCategoryPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { slug } = await params;
  const raw = await searchParams;
  const rawState = parseKatalogSearchParams(raw);

  let category;
  try {
    category = await getCatalogCategory(slug);
  } catch (error) {
    if (error instanceof PublicApiError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  if (category.redirectedFrom && category.canonicalSlug) {
    permanentRedirect(`/catalog/${category.canonicalSlug}`);
  }

  const tree = await listCatalogCategoryTree().catch(
    () => [] as Awaited<ReturnType<typeof listCatalogCategoryTree>>,
  );
  const located = findCategoryInTree(slug, tree);
  const childCategories = located?.node.children?.filter((c) => c.visibility === 'VISIBLE') ?? [];
  const ancestors = located?.ancestors ?? [];

  const [filters, settings] = await Promise.all([
    listCategoryFilters(slug).catch(() => []),
    getStorefrontSettings().catch(() => null),
  ]);
  const state = gateKatalogSearchState(
    rawState,
    filters.map((row) => row.key),
  );
  const isRosesCatalog = ROSES_SLUGS.has(slug);
  let products = EMPTY_PRODUCT_PAGE;
  let loadFailed = false;
  try {
    products = await listShelf(catalogListParams(slug, state));
  } catch {
    // A cold-cache API hiccup used to land here as an empty page with a 200 and no message.
    loadFailed = true;
  }
  const telegramUrl = settings?.telegramUrl?.trim() || null;
  const phoneHref = toTelHref(settings?.phone ?? null);
  const filtersActive = katalogHasActiveFilters(state);

  const totalPages =
    products.pageSize > 0 ? Math.max(1, Math.ceil(products.total / products.pageSize)) : 1;

  const breadcrumbItems: Array<{ name: string; href?: string }> = [{ name: 'Главная', href: '/' }];
  for (const ancestor of ancestors) {
    breadcrumbItems.push({ name: ancestor.name, href: categoryNavHref(ancestor.slug) });
  }
  breadcrumbItems.push({ name: category.name });

  // On the stem shelf the band is a bouquet budget: the builder applies it to a quoted total,
  // ready bouquets are priced as they are, so both halves obey the same chips.
  const stemBudget = isRosesCatalog ? budgetRangeFromState(state) : null;
  const roseStems = isRosesCatalog
    ? products.items.filter((item) => item.productKind === 'STEM')
    : [];
  const readyRoseBouquets = isRosesCatalog
    ? products.items.filter(
        (item) => item.productKind !== 'STEM' && productInBudgetRange(item, stemBudget),
      )
    : [];
  // The builder quotes stems, so it owns the card area only while there is a stem to price.
  const showRoseBuilder = roseStems.length > 0;
  // A roses shelf without stems still has to obey the band — the server was told to ignore it.
  const shelfItems = isRosesCatalog
    ? products.items.filter((item) => productInBudgetRange(item, stemBudget))
    : products.items;

  return (
    <main id="main-content" className="sf-container-wide py-5 sm:py-7">
      <Breadcrumbs className="mb-3" items={breadcrumbItems} />

      <header className="mb-5">
        <h1 className="sf-h1">{category.name}</h1>
        {category.seoDescription ? (
          <p className="sf-body mt-1.5 max-w-xl text-muted">{category.seoDescription}</p>
        ) : null}
      </header>

      {childCategories.length > 0 ? (
        <nav className="mb-6 flex flex-wrap gap-2" aria-label="Тематические подборки">
          {childCategories.map((child) => (
            <Link
              key={child.slug}
              href={categoryNavHref(child.slug)}
              className="sf-filter-pill text-sm"
            >
              {child.name}
            </Link>
          ))}
        </nav>
      ) : null}

      <div className="sf-catalog-stack">
        {showRoseBuilder ? (
          <RoseCatalog
            categorySlug={slug}
            state={state}
            filters={filters}
            listingKind={category.listingKind}
            stems={roseStems}
            budget={stemBudget}
          />
        ) : (
          <>
            <KatalogFiltersPanel
              categorySlug={slug}
              state={state}
              total={isRosesCatalog ? shelfItems.length : products.total}
              filters={filters}
              listingKind={category.listingKind}
            />

            {loadFailed ? (
              <section className="sf-catalog-error" role="alert">
                <p className="sf-body max-w-md text-muted">
                  Не удалось загрузить товары. Обновите страницу.
                </p>
                <Link
                  href={katalogHref(slug, state, { page: state.page })}
                  className="sf-btn sf-btn--primary"
                >
                  Обновить
                </Link>
              </section>
            ) : shelfItems.length === 0 ? (
              <CatalogEmptyState
                filtered={filtersActive}
                clearHref={filtersActive ? `/catalog/${encodeURIComponent(slug)}` : null}
                currentPath={`/catalog/${encodeURIComponent(slug)}`}
                telegramUrl={telegramUrl}
                telHref={phoneHref}
              />
            ) : (
              <ProductGrid products={shelfItems} />
            )}
          </>
        )}

        <CatalogPager
          page={state.page}
          totalPages={totalPages}
          prevHref={state.page > 1 ? katalogHref(slug, state, { page: state.page - 1 }) : null}
          nextHref={
            state.page < totalPages ? katalogHref(slug, state, { page: state.page + 1 }) : null
          }
        />
      </div>

      {showRoseBuilder && readyRoseBouquets.length > 0 ? (
        <section className="mt-10">
          <h2 className="sf-h2 mb-4">Готовые букеты из роз</h2>
          <ProductGrid products={readyRoseBouquets} />
        </section>
      ) : null}
    </main>
  );
}
