import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { CatalogPager } from '@/components/storefront/catalog-filters';
import {
  KatalogFiltersPanel,
  KatalogToolbar,
} from '@/components/storefront/katalog-filters-panel';
import { ProductGrid } from '@/components/storefront/product-grid';
import {
  RosesCatalogConfigurator,
  type RosePackagingOption,
} from '@/components/storefront/roses-catalog-configurator';
import {
  gateKatalogSearchState,
  katalogCanonicalPath,
  katalogHref,
  katalogIsFilteredOrSorted,
  katalogStateToListParams,
  parseKatalogSearchParams,
} from '@/lib/katalog-search-params';
import {
  EMPTY_PRODUCT_PAGE,
  getCatalogCategory,
  getProductBySlug,
  listCatalogCategoryTree,
  listCategoryFilters,
  listProducts,
  PublicApiError,
} from '@/lib/public-api';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { categoryNavHref, findCategoryInTree } from '@/lib/storefront-nav';

const ROSES_SLUGS = new Set(['roses', 'rozy']);

function isPackagingGroupName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return /упаков|обёрт|оберт|декор|лёнт|лент|paper|wrap/i.test(lower);
}

async function loadRosePackagingOptions(
  products: Array<{ slug: string }>,
): Promise<RosePackagingOption[]> {
  for (const item of products.slice(0, 6)) {
    try {
      const resolved = await getProductBySlug(item.slug);
      const groups = resolved.product.optionGroups ?? [];
      const group =
        groups.find((row) => isPackagingGroupName(row.name)) ??
        groups.find((row) => row.values.some((value) => value.active));
      if (!group) continue;
      const options = group.values
        .filter((value) => value.active)
        .map((value) => ({
          id: value.id,
          label: value.name,
          priceMinorDelta: value.surchargeMinor,
        }));
      if (options.length > 0) return options;
    } catch {
      /* try next product */
    }
  }
  return [];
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
      category.seoDescription?.trim() ||
      `${category.name} — доставка цветов по Гродно.`;
    const pageSuffix =
      !filteredOrSorted && state.page > 1 ? ` — страница ${state.page}` : '';
    let noIndex = filteredOrSorted || category.noIndex;

    // Out-of-range clean pagination should not stay indexable.
    if (!noIndex && state.page > 1) {
      const listParams = katalogStateToListParams(slug, state);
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

  const tree = await listCatalogCategoryTree().catch(() => [] as Awaited<ReturnType<typeof listCatalogCategoryTree>>);
  const located = findCategoryInTree(slug, tree);
  const childCategories = located?.node.children?.filter((c) => c.visibility === 'VISIBLE') ?? [];
  const ancestors = located?.ancestors ?? [];

  const filters = await listCategoryFilters(slug).catch(() => []);
  const state = gateKatalogSearchState(
    rawState,
    filters.map((row) => row.key),
  );
  const listParams = katalogStateToListParams(slug, state);
  const products = await listProducts(listParams).catch(() => EMPTY_PRODUCT_PAGE);

  const totalPages =
    products.pageSize > 0 ? Math.max(1, Math.ceil(products.total / products.pageSize)) : 1;

  const breadcrumbItems: Array<{ name: string; href?: string }> = [{ name: 'Главная', href: '/' }];
  for (const ancestor of ancestors) {
    breadcrumbItems.push({ name: ancestor.name, href: categoryNavHref(ancestor.slug) });
  }
  breadcrumbItems.push({ name: category.name });

  const hasFilters = filters.length > 0;
  const isRosesCatalog = ROSES_SLUGS.has(slug);
  const rosePackaging = isRosesCatalog
    ? await loadRosePackagingOptions(products.items)
    : [];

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
        <nav
          className="mb-6 flex flex-wrap gap-2"
          aria-label="Тематические подборки"
        >
          {childCategories.map((child) => (
            <Link key={child.slug} href={categoryNavHref(child.slug)} className="sf-filter-pill text-sm">
              {child.name}
            </Link>
          ))}
        </nav>
      ) : null}

      {isRosesCatalog ? (
        <RosesCatalogConfigurator
          products={products.items}
          packagingOptions={rosePackaging}
        />
      ) : (
        <div className={hasFilters ? 'sf-catalog-layout' : undefined}>
          {hasFilters ? (
            <aside className="sf-catalog-aside">
              <KatalogFiltersPanel
                categorySlug={slug}
                state={state}
                total={products.total}
                filters={filters}
                listingKind={category.listingKind}
                hideToolbar
              />
            </aside>
          ) : null}

          <div className="sf-catalog-main">
            <KatalogToolbar
              categorySlug={slug}
              state={state}
              total={products.total}
              listingKind={category.listingKind}
            />

            {products.items.length === 0 ? (
              <p className="sf-body text-muted">По выбранным фильтрам ничего не найдено.</p>
            ) : (
              <ProductGrid products={products.items} />
            )}

            <CatalogPager
              page={state.page}
              totalPages={totalPages}
              prevHref={
                state.page > 1 ? katalogHref(slug, state, { page: state.page - 1 }) : null
              }
              nextHref={
                state.page < totalPages ? katalogHref(slug, state, { page: state.page + 1 }) : null
              }
            />
          </div>
        </div>
      )}
    </main>
  );
}
