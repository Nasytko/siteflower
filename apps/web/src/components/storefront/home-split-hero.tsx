'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProductListItemDto } from '@bouquet-one/contracts';
import { ProductCard } from './product-card';

export type HomeHeroBanner = {
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  imageUrl: string;
  mobileImageUrl?: string | null;
  kicker?: string | null;
};

type Props = {
  banner: HomeHeroBanner;
  products: ProductListItemDto[];
  moreHref?: string;
  moreLabel?: string;
  deliveryNote?: string | null;
};

/**
 * Homepage hero: one photo on the left half, a small promo rail on the right.
 */
export function HomeSplitHero({
  banner,
  products,
  moreHref = '/akcii',
  moreLabel = 'Посмотреть больше',
  deliveryNote = null,
}: Props) {
  const scrollerRef = useRef<HTMLUListElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const syncScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) {
      setCanPrev(false);
      setCanNext(false);
      return;
    }
    const max = el.scrollWidth - el.clientWidth;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(max > 4 && el.scrollLeft < max - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    syncScrollState();
    el.addEventListener('scroll', syncScrollState, { passive: true });
    const resize = new ResizeObserver(syncScrollState);
    resize.observe(el);
    return () => {
      el.removeEventListener('scroll', syncScrollState);
      resize.disconnect();
    };
  }, [products.length, syncScrollState]);

  function scrollByCard(direction: -1 | 1) {
    const el = scrollerRef.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>('li');
    const step = card ? card.offsetWidth + 12 : el.clientWidth * 0.8;
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  }

  const kicker = banner.kicker?.trim();
  const showRail = products.length > 0;

  return (
    <section className="sf-split-hero" aria-label="Главный баннер">
      <div className="sf-container-wide">
        <div className={`sf-split-hero__grid${showRail ? '' : ' sf-split-hero__grid--solo'}`}>
          <div className="sf-split-hero__banner">
            <div className="sf-split-hero__media">
              {banner.mobileImageUrl ? (
                <>
                  <Image
                    src={banner.mobileImageUrl}
                    alt=""
                    fill
                    priority
                    sizes="(max-width: 900px) 100vw, 50vw"
                    className="object-cover sm:hidden"
                  />
                  <Image
                    src={banner.imageUrl}
                    alt=""
                    fill
                    priority
                    sizes="(max-width: 900px) 100vw, 50vw"
                    className="object-cover hidden sm:block"
                  />
                </>
              ) : (
                <Image
                  src={banner.imageUrl}
                  alt=""
                  fill
                  priority
                  sizes="(max-width: 900px) 100vw, 50vw"
                  className="object-cover"
                />
              )}
            </div>
            <div className="sf-split-hero__overlay">
              {kicker ? <p className="sf-split-hero__kicker">{kicker}</p> : null}
              <p className="sf-split-hero__headline">
                <HeadlineText title={banner.title} />
              </p>
              {banner.subtitle ? (
                <p className="sf-split-hero__subtitle">{banner.subtitle}</p>
              ) : null}
              <Link href={banner.ctaHref} className="sf-home-btn sf-split-hero__cta">
                {banner.ctaLabel}
                <span aria-hidden>→</span>
              </Link>
            </div>
            {deliveryNote ? (
              <p className="sf-split-hero__badge">
                <TruckIcon />
                <span>{deliveryNote}</span>
              </p>
            ) : null}
          </div>

          {showRail ? (
            <aside className="sf-split-hero__promo" aria-label="Акционные товары">
              <div className="sf-split-hero__promo-head">
                <p className="sf-split-hero__promo-title">Акции</p>
                <div className="sf-split-hero__promo-nav">
                  <button
                    type="button"
                    className="sf-split-hero__arrow"
                    aria-label="Предыдущие товары"
                    disabled={!canPrev}
                    onClick={() => scrollByCard(-1)}
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="sf-split-hero__arrow"
                    aria-label="Следующие товары"
                    disabled={!canNext}
                    onClick={() => scrollByCard(1)}
                  >
                    ›
                  </button>
                </div>
              </div>

              <ul ref={scrollerRef} className="sf-split-hero__track">
                {products.map((product, index) => (
                  <li key={product.id}>
                    <ProductCard
                      product={product}
                      priority={index < 2}
                      variant="compact"
                      sizes="(max-width: 900px) 58vw, 14rem"
                    />
                  </li>
                ))}
              </ul>

              <Link href={moreHref} className="sf-split-hero__more">
                {moreLabel}
                <span aria-hidden>→</span>
              </Link>
            </aside>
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
      <em className="sf-split-hero__accent">{trimmed.slice(cut + 1)}</em>
    </>
  );
}

function TruckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="sf-split-hero__badge-icon"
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
