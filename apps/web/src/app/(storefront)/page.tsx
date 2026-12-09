import type { Metadata } from 'next';
import type { HomepageConfigDto, ProductListItemDto } from '@bouquet-one/contracts';
import {
  DEFAULT_HOMEPAGE_SEO_DESCRIPTION,
  DEFAULT_HOMEPAGE_SEO_TITLE,
  formatPriceFromMinor,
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
const ROSES_ANCHOR = 'home-roses';
const BOUQUETS_ANCHOR = 'home-bouquets';
const HERO_FALLBACK_IMAGE = '/home/hero-boutique.jpg';
const LIST_PAGE_SIZE = 48;

function heroImageUrl(homepage: HomepageConfigDto): string {
  const uploaded = homepage.heroSlides?.find((slide) => slide.enabled && slide.imageUrl)?.imageUrl;
  if (!uploaded) return HERO_FALLBACK_IMAGE;
  if (uploaded.startsWith('/media/') || /^https?:\/\//i.test(uploaded)) return uploaded;
  if (uploaded === HERO_FALLBACK_IMAGE) return uploaded;
  return HERO_FALLBACK_IMAGE;
}

function roseFromLabel(products: ProductListItemDto[]): string | null {
  const first = products[0]?.defaultVariant?.priceMinor;
  if (!first) return null;
  try {
    return formatPriceFromMinor(first);
  } catch {
    return null;
  }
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
    .then((page) => pickHomeBouquets(page.items, 12))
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
  const rosePriceFrom = roseFromLabel(roses);
  const heroTitle =
    seo.h1?.trim() ||
    `\u0426\u0432\u0435\u0442\u044b \u0438 \u0431\u0443\u043a\u0435\u0442\u044b \u0441 \u0434\u043e\u0441\u0442\u0430\u0432\u043a\u043e\u0439 \u0432 ${settings.city}`;
  const websiteLd = buildWebSiteJsonLd({
    name: settings.brandName || 'BUKET \u21161',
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
        h1={heroTitle}
        city={settings.city}
        imageUrl={heroImageUrl(homepage)}
        bouquetsAnchor={BOUQUETS_ANCHOR}
        rosesAnchor={ROSES_ANCHOR}
        workingHours={settings.workingHours}
        roseFromLabel={rosePriceFrom}
      />

      <HomePerks />

      <div id={PRODUCTS_ANCHOR} className="sf-anchor">
        {roses.length > 0 ? (
          <section className="sf-home-section" aria-labelledby={ROSES_ANCHOR}>
            <div className="sf-container-wide">
              <div className="sf-home-head2">
                <div>
                  <h2 id={ROSES_ANCHOR} className="sf-home-h2">
                    {'\u0420\u043e\u0437\u044b'}
                  </h2>
                  <p className="sf-home-sub">
                    {'\u041e\u0442'} {MIN_STEM_LINE_QUANTITY} {'\u0448\u0442\u0443\u043a \u00b7 '}
                    {rosePriceFrom
                      ? `\u043e\u0442 ${rosePriceFrom} \u0437\u0430 \u0432\u0435\u0442\u043a\u0443`
                      : '\u0446\u0435\u043d\u0430 \u0437\u0430 \u0432\u0435\u0442\u043a\u0443'}
                  </p>
                </div>
                <TrackedLink
                  href="/catalog/roses"
                  className="sf-btn sf-btn--primary sf-btn--sm"
                  track={{ event: 'catalog_link', payload: { target: 'roses', placement: 'home' } }}
                >
                  {'\u0412\u0441\u0435 \u0440\u043e\u0437\u044b'}
                </TrackedLink>
              </div>
              <HomeRoses products={roses} />
            </div>
          </section>
        ) : null}

        {bouquets.length > 0 ? (
          <section className="sf-home-section" aria-labelledby={BOUQUETS_ANCHOR}>
            <div className="sf-container-wide">
              <div className="sf-home-head2">
                <div>
                  <h2 id={BOUQUETS_ANCHOR} className="sf-home-h2">
                    {'\u0411\u0443\u043a\u0435\u0442\u044b'}
                  </h2>
                  <p className="sf-home-sub">
                    {
                      '\u0413\u043e\u0442\u043e\u0432\u044b\u0435 \u0431\u0443\u043a\u0435\u0442\u044b \u043f\u043e \u0431\u044e\u0434\u0436\u0435\u0442\u0443 \u0438 \u043d\u0430\u0441\u0442\u0440\u043e\u0435\u043d\u0438\u044e'
                    }
                  </p>
                </div>
                <TrackedLink
                  href="/catalog/bouquets"
                  className="sf-btn sf-btn--primary sf-btn--sm"
                  track={{
                    event: 'catalog_link',
                    payload: { target: 'bouquets', placement: 'home' },
                  }}
                >
                  {'\u0412\u0441\u0435 \u0431\u0443\u043a\u0435\u0442\u044b'}
                </TrackedLink>
              </div>
              <HomeBouquets
                products={bouquets}
                florist={
                  <HomeFloristCard
                    telegramUrl={telegramUrl}
                    telHref={telHref}
                    phone={settings.phone}
                    instagramUrl={settings.instagramUrl}
                    workingHours={settings.workingHours}
                  />
                }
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
