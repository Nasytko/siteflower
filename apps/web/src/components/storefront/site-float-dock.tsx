'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { trackEvent } from '@/lib/analytics';
import { readCart } from '@/lib/cart';
import { cartCompositionCount } from '@/lib/cart-labels';
import {
  BagIcon,
  ChatIcon,
  CloseIcon,
  InstagramIcon,
  PhoneIcon,
  TelegramIcon,
} from './site-icons';
import type { SiteContacts } from './site-menu';

type Props = {
  contacts: SiteContacts;
};

/** Mobile-only dock: contact panel + cart. Desktop already has both in the header. */
export function SiteFloatDock({ contacts }: Props) {
  const pathname = usePathname();
  const [cartCount, setCartCount] = useState(0);
  const [contactOpen, setContactOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  const channels = [
    contacts.telegramUrl
      ? {
          key: 'telegram' as const,
          href: contacts.telegramUrl,
          label: 'Telegram',
          icon: <TelegramIcon />,
          external: true,
        }
      : null,
    contacts.telHref
      ? {
          key: 'phone' as const,
          href: contacts.telHref,
          label: contacts.phone
            ? `\u041f\u043e\u0437\u0432\u043e\u043d\u0438\u0442\u044c \u00b7 ${contacts.phone}`
            : '\u041f\u043e\u0437\u0432\u043e\u043d\u0438\u0442\u044c',
          icon: <PhoneIcon />,
          external: false,
        }
      : null,
    contacts.instagramUrl
      ? {
          key: 'instagram' as const,
          href: contacts.instagramUrl,
          label: 'Instagram',
          icon: <InstagramIcon />,
          external: true,
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  useEffect(() => {
    const syncCart = () => setCartCount(cartCompositionCount(readCart()));
    syncCart();
    window.addEventListener('bouquet:cart', syncCart as EventListener);
    window.addEventListener('storage', syncCart);
    return () => {
      window.removeEventListener('bouquet:cart', syncCart as EventListener);
      window.removeEventListener('storage', syncCart);
    };
  }, []);

  useEffect(() => {
    setContactOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!contactOpen) return;
    const onPointer = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (target && rootRef.current && !rootRef.current.contains(target)) {
        setContactOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContactOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('touchstart', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('touchstart', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [contactOpen]);

  return (
    <div
      ref={rootRef}
      className="sf-dock"
      aria-label={'\u0411\u044b\u0441\u0442\u0440\u044b\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044f'}
    >
      {channels.length > 0 ? (
        <div className="sf-dock__contact">
          {contactOpen ? (
            <div id={panelId} className="sf-dock__panel" role="menu">
              {channels.map((channel) => (
                <a
                  key={channel.key}
                  href={channel.href}
                  className="sf-dock__channel"
                  data-tone={channel.key}
                  role="menuitem"
                  {...(channel.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  onClick={() => {
                    trackEvent('contact_click', {
                      channel: channel.key,
                      placement: 'float_dock',
                    });
                    setContactOpen(false);
                  }}
                >
                  <span className="sf-dock__channel-icon" aria-hidden>
                    {channel.icon}
                  </span>
                  <span>{channel.label}</span>
                </a>
              ))}
            </div>
          ) : null}
          <button
            type="button"
            className={`sf-dock__btn${contactOpen ? ' is-open' : ''}`}
            aria-label={'\u0421\u0432\u044f\u0437\u0430\u0442\u044c\u0441\u044f'}
            aria-expanded={contactOpen}
            aria-controls={contactOpen ? panelId : undefined}
            title={'\u0421\u0432\u044f\u0437\u0430\u0442\u044c\u0441\u044f'}
            onClick={() => setContactOpen((open) => !open)}
          >
            {contactOpen ? <CloseIcon /> : <ChatIcon />}
            <span className="sf-dock__label">{'\u0421\u0432\u044f\u0437\u0430\u0442\u044c\u0441\u044f'}</span>
          </button>
        </div>
      ) : null}

      <Link
        href="/cart"
        className="sf-dock__btn"
        aria-label={
          cartCount > 0
            ? `\u041a\u043e\u0440\u0437\u0438\u043d\u0430, \u0442\u043e\u0432\u0430\u0440\u043e\u0432: ${cartCount}`
            : '\u041a\u043e\u0440\u0437\u0438\u043d\u0430'
        }
        title={'\u041a\u043e\u0440\u0437\u0438\u043d\u0430'}
        onClick={() => trackEvent('catalog_link', { target: 'cart', placement: 'float_dock' })}
      >
        <BagIcon />
        <span className="sf-dock__label">{'\u041a\u043e\u0440\u0437\u0438\u043d\u0430'}</span>
        {cartCount > 0 ? (
          <span className="sf-dock__count" aria-hidden>
            {cartCount > 99 ? '99+' : cartCount}
          </span>
        ) : null}
      </Link>
    </div>
  );
}
