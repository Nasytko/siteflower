import type { ReactNode } from 'react';
import { CartAddedDialogProvider } from '@/components/storefront/cart-added-dialog';
import { RoseDecorationDialogProvider } from '@/components/storefront/rose-decoration-dialog';
import { FavoritesProvider } from '@/components/storefront/favorites-provider';
import { StorefrontFooter } from '@/components/storefront/footer';
import { StorefrontHeader } from '@/components/storefront/header';
import type { SiteContacts } from '@/components/storefront/site-menu';
import { getFixedLegalSeller } from '@/lib/legal-content';
import { getStorefrontSettings, hasActivePromotions } from '@/lib/public-api';
import {
  buildSmartPrimaryNav,
  shortShopAddress,
  telHref,
  yandexMapsHref,
} from '@/lib/smart-nav';
import { HOMEPAGE_BRAND_ALTERNATE_NAMES } from '@bouquet-one/contracts';
import { buildOrganizationJsonLd, serializeJsonLd } from '@/lib/seo/json-ld';
import { getSiteUrl } from '@/lib/seo/site-url';
import { SiteFloatDock } from '@/components/storefront/site-float-dock';

/** Avoid build-time API dependency / Next 16 `/_global-error` prerender flake when API is down. */
export const dynamic = 'force-dynamic';

export default async function StorefrontLayout({ children }: { children: ReactNode }) {
  const settings = await getStorefrontSettings();
  const seller = getFixedLegalSeller(settings);
  const promotionsLive = await hasActivePromotions();
  const navItems = buildSmartPrimaryNav({ hasPromotions: promotionsLive });

  const contacts: SiteContacts = {
    phone: settings.phone,
    telHref: telHref(settings.phone),
    address: settings.address,
    mapsHref: settings.address ? yandexMapsHref(settings.address) : null,
    workingHours: settings.workingHours,
    telegramUrl: settings.telegramUrl,
    instagramUrl: settings.instagramUrl,
  };

  const orgLd = buildOrganizationJsonLd({
    name: settings.brandName,
    alternateName: [...HOMEPAGE_BRAND_ALTERNATE_NAMES],
    url: getSiteUrl(),
    logoUrl: `${getSiteUrl()}/brand/logo.png`,
    phone: settings.phone,
    address: settings.address,
    city: settings.city,
    workingHours: settings.workingHours,
    sameAs: [settings.instagramUrl, settings.telegramUrl],
  });

  return (
    <FavoritesProvider>
      <CartAddedDialogProvider>
        <RoseDecorationDialogProvider>
        <div data-area="storefront" className="flex min-h-screen flex-col bg-background text-foreground">
          <StorefrontHeader
            addressLabel={shortShopAddress(settings.address) ?? settings.city}
            contacts={contacts}
            navItems={navItems}
          />
          <div className="flex-1">{children}</div>
          <StorefrontFooter
            brandName={settings.brandName}
            aboutSummary={settings.aboutSummary}
            contacts={contacts}
            seller={seller}
            showPromotions={promotionsLive}
          />
          <SiteFloatDock contacts={contacts} />
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: serializeJsonLd(orgLd) }}
          />
        </div>
        </RoseDecorationDialogProvider>
      </CartAddedDialogProvider>
    </FavoritesProvider>
  );
}
