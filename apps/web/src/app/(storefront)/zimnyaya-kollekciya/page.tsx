import Link from 'next/link';
import type { Metadata } from 'next';
import { WINTER_COLLECTION_TRAIT_KEY } from '@bouquet-one/contracts';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { ProductGrid } from '@/components/storefront/product-grid';
import { bouquetCountLabel } from '@/lib/catalog-search-params';
import { EMPTY_PRODUCT_PAGE, listProducts } from '@/lib/public-api';
import { buildPageMetadata } from '@/lib/seo/metadata';

const PAGE_SIZE = 24;

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata({
    title: 'Зимняя коллекция',
    description:
      'Зимние букеты и композиции с доставкой по Гродно — холодная палитра и сезонные акценты.',
    path: '/zimnyaya-kollekciya',
  });
}

export default async function WinterCollectionPage() {
  const products = await listProducts({
    traitKeys: WINTER_COLLECTION_TRAIT_KEY,
    pageSize: PAGE_SIZE,
    sort: 'recommended',
  }).catch(() => EMPTY_PRODUCT_PAGE);

  return (
    <main id="main-content" className="sf-winter" data-theme="winter">
      <div className="sf-container-wide">
        <Breadcrumbs
          className="mb-3"
          items={[{ name: 'Главная', href: '/' }, { name: 'Зимняя коллекция' }]}
        />

        <header className="mb-6">
          <h1 className="sf-h1">
            <WinterFlake />
            Зимняя коллекция
          </h1>
          <p className="sf-body mt-1.5 max-w-xl">
            Сезонные букеты и композиции в холодной палитре — для праздников и тёплых жестов зимой.
          </p>
          {products.total > 0 ? (
            <p className="sf-small mt-3">Найдено {bouquetCountLabel(products.total)}</p>
          ) : null}
        </header>

        {products.items.length === 0 ? (
          <div className="sf-panel flex flex-col items-center gap-3 px-6 py-14 text-center">
            <p className="sf-h2">Коллекция скоро появится</p>
            <p className="sf-body max-w-md">
              Пока можно выбрать букеты из основного каталога — отметим зимние позиции в админке.
            </p>
            <Link href="/catalog/bouquets" className="sf-cta mt-2">
              Смотреть букеты
            </Link>
          </div>
        ) : (
          <ProductGrid products={products.items} />
        )}
      </div>
    </main>
  );
}

function WinterFlake() {
  return (
    <svg viewBox="0 0 24 24" className="sf-winter__flake" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M12 2v20M4.5 6.5l15 11M19.5 6.5l-15 11" strokeLinecap="round" />
      <path d="M12 5.2 10.2 3.8M12 5.2l1.8-1.4M12 18.8l-1.8 1.4M12 18.8l1.8 1.4" strokeLinecap="round" />
    </svg>
  );
}
