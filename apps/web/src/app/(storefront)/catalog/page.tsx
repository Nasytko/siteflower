import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/storefront/breadcrumbs';
import { CatalogHub } from '@/components/storefront/catalog-hub';
import { CATALOG_HUB_TILES } from '@/lib/catalog-hub';
import { getStorefrontSettings, listProducts } from '@/lib/public-api';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { telHref as toTelHref } from '@/lib/smart-nav';

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata({
    title: 'Каталог',
    description: 'Букеты и цветы поштучно с доставкой по Гродно.',
    path: '/catalog',
  });
}

async function loadCategoryCovers(): Promise<Record<string, string | null>> {
  const entries = await Promise.all(
    CATALOG_HUB_TILES.map(async (tile) => {
      const page = await listProducts({
        categorySlug: tile.slug,
        sort: 'newest',
        pageSize: 1,
      }).catch(() => null);
      const url = page?.items[0]?.primaryImageUrl?.trim() || null;
      return [tile.slug, url] as const;
    }),
  );
  return Object.fromEntries(entries);
}

export default async function CatalogIndexPage() {
  const [settings, images] = await Promise.all([
    getStorefrontSettings().catch(() => null),
    loadCategoryCovers(),
  ]);

  const telegramUrl = settings?.telegramUrl?.trim() || null;
  const telHref = toTelHref(settings?.phone ?? null);

  return (
    <main id="main-content" className="sf-container-wide sf-ch-page">
      <Breadcrumbs className="mb-3" items={[{ name: 'Главная', href: '/' }, { name: 'Каталог' }]} />
      <header className="sf-ch-page__head">
        <h1 className="sf-h1">Каталог</h1>
      </header>
      <CatalogHub images={images} telegramUrl={telegramUrl} telHref={telHref} />
    </main>
  );
}
