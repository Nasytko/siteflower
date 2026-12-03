'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { trackEvent, type AnalyticsEventMap } from '@/lib/analytics';

export type LinkTrack =
  | { event: 'catalog_link'; payload: AnalyticsEventMap['catalog_link'] }
  | { event: 'contact_click'; payload: AnalyticsEventMap['contact_click'] };

type Props = {
  href: string;
  track: LinkTrack;
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
};

function isExternal(href: string): boolean {
  return /^(https?:|tel:|mailto:)/i.test(href);
}

/** Server-rendered link that reports a click through the shared analytics map. */
export function TrackedLink({ href, track, className, children, ...rest }: Props) {
  const onClick = () => {
    if (track.event === 'catalog_link') trackEvent('catalog_link', track.payload);
    else trackEvent('contact_click', track.payload);
  };
  if (isExternal(href)) {
    const web = /^https?:/i.test(href);
    return (
      <a
        href={href}
        className={className}
        onClick={onClick}
        aria-label={rest['aria-label']}
        {...(web ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      >
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={className} onClick={onClick} aria-label={rest['aria-label']}>
      {children}
    </Link>
  );
}

/** In-page anchor with smooth scroll (instant when the user prefers reduced motion). */
export function ScrollToLink({
  targetId,
  className,
  children,
  'aria-label': ariaLabel,
}: {
  targetId: string;
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
}) {
  return (
    <a
      href={`#${targetId}`}
      className={className}
      aria-label={ariaLabel}
      onClick={(event) => {
        trackEvent('home_choose_bouquet', {});
        const target = document.getElementById(targetId);
        if (!target) return;
        event.preventDefault();
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
        window.history.replaceState(null, '', `#${targetId}`);
      }}
    >
      {children}
    </a>
  );
}
