import Image from 'next/image';
import Link from 'next/link';
import type {
  HomepageBannerHeight,
  HomepageBannerOverlay,
  HomepageBannerTextAlign,
} from '@bouquet-one/contracts';
import { safeStorefrontHref } from '@/lib/safe-href';

export type HomeBannerProps = {
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  imageUrl: string;
  mobileImageUrl?: string | null;
  kicker?: string | null;
  deliveryNote?: string | null;
  layoutHeight?: HomepageBannerHeight | null;
  layoutHeightMobile?: HomepageBannerHeight | null;
  textAlign?: HomepageBannerTextAlign | null;
  overlayStrength?: HomepageBannerOverlay | null;
};

/**
 * Full-width homepage banner — edge-to-edge photo in the wide container,
 * overlay copy, CTA, optional delivery badge. Height comes from admin presets.
 */
export function HomeBanner({
  title,
  subtitle,
  ctaLabel,
  ctaHref,
  imageUrl,
  mobileImageUrl = null,
  kicker = null,
  deliveryNote = null,
  layoutHeight = 'regular',
  layoutHeightMobile = 'regular',
  textAlign = 'left',
  overlayStrength = 'medium',
}: HomeBannerProps) {
  const height = layoutHeight ?? 'regular';
  const heightMobile = layoutHeightMobile ?? 'regular';
  const align = textAlign ?? 'left';
  const overlay = overlayStrength ?? 'medium';
  const kickerText = kicker?.trim();
  const safeCtaHref = safeStorefrontHref(ctaHref);

  return (
    <section
      className="sf-home-banner"
      aria-label="Главный баннер"
      data-height={height}
      data-height-mobile={heightMobile}
      data-align={align}
      data-overlay={overlay}
    >
      <div className="sf-container-wide">
        <div className="sf-home-banner__frame">
          <div className="sf-home-banner__media">
            {mobileImageUrl ? (
              <>
                <Image
                  src={mobileImageUrl}
                  alt=""
                  fill
                  priority
                  sizes="100vw"
                  className="object-cover sm:hidden"
                />
                <Image
                  src={imageUrl}
                  alt=""
                  fill
                  priority
                  sizes="100vw"
                  className="object-cover hidden sm:block"
                />
              </>
            ) : (
              <Image
                src={imageUrl}
                alt=""
                fill
                priority
                sizes="100vw"
                className="object-cover"
              />
            )}
          </div>

          <div className="sf-home-banner__veil" aria-hidden />

          <div className="sf-home-banner__overlay">
            {kickerText ? <p className="sf-home-banner__kicker">{kickerText}</p> : null}
            <p className="sf-home-banner__headline">
              <HeadlineText title={title} />
            </p>
            {subtitle ? <p className="sf-home-banner__subtitle">{subtitle}</p> : null}
            <Link href={safeCtaHref} className="sf-home-btn sf-home-banner__cta">
              {ctaLabel}
              <span aria-hidden>→</span>
            </Link>
          </div>

          {deliveryNote ? (
            <p className="sf-home-banner__badge">
              <TruckIcon />
              <span>{deliveryNote}</span>
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function HeadlineText({ title }: { title: string }) {
  const trimmed = title.trim();
  const cut = trimmed.lastIndexOf(' ');
  if (cut <= 0) return <>{trimmed}</>;
  return (
    <>
      {trimmed.slice(0, cut)}{' '}
      <em className="sf-home-banner__accent">{trimmed.slice(cut + 1)}</em>
    </>
  );
}

function TruckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="sf-home-banner__badge-icon"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      aria-hidden
    >
      <path d="M3 7.5h11v9H3zM14 10.5h4.2L21 14v2.5h-7" strokeLinejoin="round" />
      <circle cx="7" cy="17.5" r="1.5" />
      <circle cx="17" cy="17.5" r="1.5" />
    </svg>
  );
}
