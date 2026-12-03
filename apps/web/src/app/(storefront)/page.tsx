import type { Metadata } from 'next';
import type { HomepageConfigDto, ProductListItemDto } from '@bouquet-one/contracts';
import {
  DEFAULT_HOMEPAGE_SEO_DESCRIPTION,
  DEFAULT_HOMEPAGE_SEO_TITLE,
  HOMEPAGE_BRAND_ALTERNATE_NAMES,
  MIN_STEM_LINE_QUANTITY,
  resolveHomepageSeo,
} from '@bouquet-one/contracts';
import { getHomepageConfig, getStorefrontSettings, listProducts } from '@/lib/public-api';
import { HOME_FAQ, pickHomeBouquets, pickHomeRoses } from '@/lib/home-content';
import { SHOP_PHOTO_URL } from '@/lib/storefront-content';
import { telHref as toTelHref, yandexMapsHref } from '@/lib/smart-nav';
import { buildFaqJsonLd, buildWebSiteJsonLd, serializeJsonLd } from '@/lib/seo/json-ld';
import { buildPageMetadata } from '@/lib/seo/metadata';
import { getSiteUrl } from '@/lib/seo/site-url';
import { HomeAnalytics } from '@/components/storefront/home-analytics';
import { HomeBouquets } from '@/components/storefront/home-bouquets';
import { HomeFloristCard } from '@/components/storefront/home-florist-card';
import { HomeHero } from '@/components/storefront/home-hero';
import { HomePerks } from '@/components/storefront/home-perks';
import { HomeReviewsFaq } from '@/components/storefront/home-reviews-faq';
import { HomeRoses } from '@/components/storefront/home-roses';
import { HomeShop } from '@/components/storefront/home-shop';
import { TrackedLink } from '@/components/storefront/tracked-link';

const PRODUCTS_ANCHOR = 'catalog-start';
const HERO_FALLBACK_IMAGE = '/home/hero-boutique.jpg';
/** Over-fetch: the public listing has no kind/availability filter. */
const LIST_PAGE_SIZE = 48;

/**
 * Real CMS media uploads (`/media/…` or absolute URL) win.
 * Bundled placeholders under `/categories/` use the boutique hero.
 */
function heroImageUrl(homepage: HomepageConfigDto): string {
  const uploaded = homepage.heroSlides?.find((slide) => slide.enabled && slide.imageUrl)?.imageUrl;
  if (!uploaded) return HERO_FALLBACK_IMAGE;
  if (uploaded.startsWith('/media/') || /^https?:\/\//i.test(uploaded)) return uploaded;
  if (uploaded === HERO_FALLBACK_IMAGE) return uploaded;
  return HERO_FALLBACK_IMAGE;
}

export async function generateMetadata(): Promise<Metadata> {
  try {
    const homepage = await getHomepageConfig();
    const seo = resolveHomepageSeo(homepage);
    return buildPageMetadata({
      title: seo.title,
      description: seo.description,
      path: '/',
      imageUrl: heroImageUrl(homepage),
    });
  } catch {
    return buildPageMetadata({
      title: DEFAULT_HOMEPAGE_SEO_TITLE,
      description: DEFAULT_HOMEPAGE_SEO_DESCRIPTION,
      path: '/',
    });
  }
}

async function loadRoses(): Promise<ProductListItemDto[]> {
  const fromCategory = await listProducts({
    categorySlug: 'roses',
    sort: 'price_asc',
    pageSize: LIST_PAGE_SIZE,
  })
    .then((page) => pickHomeRoses(page.items))
    .catch(() => [] as ProductListItemDto[]);
  if (fromCategory.length > 0) return fromCategory;
  return listProducts({ flowerTypeSlug: 'roza', sort: 'price_asc', pageSize: LIST_PAGE_SIZE })
    .then((page) => pickHomeRoses(page.items))
    .catch(() => [] as ProductListItemDto[]);
}

async function loadBouquets(): Promise<ProductListItemDto[]> {
  return listProducts({ categorySlug: 'bouquets', sort: 'newest', pageSize: LIST_PAGE_SIZE })
    .then((page) => pickHomeBouquets(page.items))
    .catch(() => [] as ProductListItemDto[]);
}

export default async function StorefrontHomePage() {
  const [homepage, settings, roses, bouquets] = await Promise.all([
    getHomepageConfig(),
    getStorefrontSettings(),
    loadRoses(),
    loadBouquets(),
  ]);

  const seo = resolveHomepageSeo(homepage);
  const telHref = toTelHref(settings.phone);
  const telegramUrl = settings.telegramUrl?.trim() || null;
  const websiteLd = buildWebSiteJsonLd({
    name: settings.brandName || 'BUKET №1',
    alternateName: [...HOMEPAGE_BRAND_ALTERNATE_NAMES],
    url: getSiteUrl(),
  });

  return (
    <main id="main-content" className="sf-home">
      <HomeAnalytics />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildFaqJsonLd(HOME_FAQ)) }}
      />

      <HomeHero
        h1={seo.h1}
        city={settings.city}
        imageUrl={heroImageUrl(homepage)}
        productsAnchor={PRODUCTS_ANCHOR}
        workingHours={settings.workingHours}
      />

      <HomePerks />

      <div id={PRODUCTS_ANCHOR} className="sf-anchor">
        {roses.length > 0 ? (
          <section className="sf-home-section" aria-labelledby="home-roses">
            <div className="sf-container-wide">
              <div className="sf-home-head2">
                <div>
                  <h2 id="home-roses" className="sf-home-h2">
                    Розы
                  </h2>
                  <p className="sf-home-sub">
                    От {MIN_STEM_LINE_QUANTITY} штук · цена за ветку
                  </p>
                </div>
                <TrackedLink
                  href="/catalog/roses"
                  className="sf-btn sf-btn--primary sf-btn--sm"
                  track={{ event: 'catalog_link', payload: { target: 'roses', placement: 'home' } }}
                >
                  Все розы
                </TrackedLink>
              </div>
              <HomeRoses products={roses} />
            </div>
          </section>
        ) : null}

        {bouquets.length > 0 ? (
          <section className="sf-home-section" aria-labelledby="home-bouquets">
            <div className="sf-container-wide">
              <div className="sf-home-head2">
                <div>
                  <h2 id="home-bouquets" className="sf-home-h2">
                    Букеты
                  </h2>
                  <p className="sf-home-sub">Готовые букеты на любой повод</p>
                </div>
                <TrackedLink
                  href="/catalog/bouquets"
                  className="sf-btn sf-btn--primary sf-btn--sm"
                  track={{ event: 'catalog_link', payload: { target: 'bouquets', placement: 'home' } }}
                >
                  Все букеты
                </TrackedLink>
              </div>
              <HomeBouquets
                products={bouquets}
                aside={<HomeFloristCard telegramUrl={telegramUrl} telHref={telHref} />}
              />
            </div>
          </section>
        ) : null}
      </div>

      <HomeReviewsFaq
        mapsHref={settings.address ? yandexMapsHref(settings.address) : null}
        instagramUrl={settings.instagramUrl}
      />

      <HomeShop
        address={settings.address}
        workingHours={settings.workingHours}
        phone={settings.phone}
        telHref={telHref}
        photoUrl={SHOP_PHOTO_URL}
      />
    </main>
  );
}
