'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { trackEvent } from '@/lib/analytics';
import { readCart } from '@/lib/cart';
import { cartCompositionCount } from '@/lib/cart-labels';
import {
  BagIcon,
  CatalogIcon,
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

/** Fixed right-side actions: catalog, contact channels, cart with live count. */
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
          label: contacts.phone ? `Позвонить · ${contacts.phone}` : 'Позвонить',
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
    <div ref={rootRef} className="sf-dock" aria-label="Быстрые действия">
      <Link
        href="/catalog"
        className="sf-dock__btn"
        aria-label="Весь каталог"
        title="Весь каталог"
        onClick={() => trackEvent('catalog_link', { target: 'catalog', placement: 'float_dock' })}
      >
        <CatalogIcon />
        <span className="sf-dock__label">Каталог</span>
      </Link>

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
                  {...(channel.external
                    ? { target: '_blank', rel: 'noopener noreferrer' }
                    : {})}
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
            aria-label="Связаться"
            aria-expanded={contactOpen}
            aria-controls={contactOpen ? panelId : undefined}
            title="Связаться"
            onClick={() => setContactOpen((open) => !open)}
          >
            {contactOpen ? <CloseIcon /> : <ChatIcon />}
            <span className="sf-dock__label">Связаться</span>
          </button>
        </div>
      ) : null}

      <Link
        href="/cart"
        className="sf-dock__btn"
        aria-label={cartCount > 0 ? `Корзина, позиций: ${cartCount}` : 'Корзина'}
        title="Корзина"
        onClick={() => trackEvent('catalog_link', { target: 'cart', placement: 'float_dock' })}
      >
        <BagIcon />
        <span className="sf-dock__label">Корзина</span>
        {cartCount > 0 ? (
          <span className="sf-dock__count" aria-hidden>
            {cartCount > 99 ? '99+' : cartCount}
          </span>
        ) : null}
      </Link>
    </div>
  );
}
