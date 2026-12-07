'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { trackEvent } from '@/lib/analytics';
import { readCart } from '@/lib/cart';
import { cartCompositionCount } from '@/lib/cart-labels';
import { BrandLogo } from './brand-logo';
import type { PrimaryNavItem } from './primary-nav';
import { BagIcon, ClockIcon, HeartIcon, MenuIcon, PhoneIcon, PinIcon } from './site-icons';
import { SiteMenu, type SiteContacts } from './site-menu';

type Props = {
  addressLabel: string | null;
  contacts: SiteContacts;
  navItems: PrimaryNavItem[];
};

function navTrackTarget(item: PrimaryNavItem): 'roses' | 'bouquets' | 'catalog' | 'cart' | null {
  if (item.id === 'rozy') return 'roses';
  if (item.id === 'bukety') return 'bouquets';
  return null;
}

/**
 * Compact commercial header:
 * - utility row with logo / menu / contacts / favorites / cart
 * - desktop category row for fastest paths to Roses and Bouquets
 */
export function StorefrontHeader({ addressLabel, contacts, navItems }: Props) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const menuId = useId();
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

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

  return (
    <>
      <header className="sf-header">
        <div className="sf-header__row sf-container-wide">
          <BrandLogo className="sf-header__logo" />

          <button
            ref={menuButtonRef}
            type="button"
            className="sf-header__menu-btn"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? menuId : undefined}
            aria-haspopup="dialog"
            onClick={() => {
              setMenuOpen(true);
              trackEvent('menu_open', {});
            }}
          >
            <MenuIcon />
            <span className="sf-header__menu-label">{'\u041c\u0435\u043d\u044e'}</span>
          </button>

          <div className="sf-header__info">
            {addressLabel ? (
              contacts.mapsHref ? (
                <a
                  href={contacts.mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sf-header__info-item"
                  title={'\u041e\u0442\u043a\u0440\u044b\u0442\u044c \u0432 \u042f\u043d\u0434\u0435\u043a\u0441 \u041a\u0430\u0440\u0442\u0430\u0445'}
                >
                  <PinIcon />
                  <span>{addressLabel}</span>
                </a>
              ) : (
                <span className="sf-header__info-item">
                  <PinIcon />
                  <span>{addressLabel}</span>
                </span>
              )
            ) : null}
            {contacts.workingHours ? (
              <span className="sf-header__info-item sf-header__hours">
                <ClockIcon />
                <span>
                  <span className="sf-header__hours-label">{'\u0421\u0435\u0433\u043e\u0434\u043d\u044f:'}</span>
                  {contacts.workingHours}
                </span>
              </span>
            ) : null}
          </div>

          <div className="sf-header__end">
            {contacts.telHref ? (
              <a
                href={contacts.telHref}
                className="sf-header__phone"
                onClick={() =>
                  trackEvent('contact_click', { channel: 'phone', placement: 'header' })
                }
              >
                <PhoneIcon />
                <span>{contacts.phone}</span>
              </a>
            ) : null}
            <Link
              href="/favorites"
              className="sf-header__icon-btn sf-header__icon-btn--heart"
              aria-label={'\u0418\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0435'}
            >
              <HeartIcon />
            </Link>
            <Link
              href="/cart"
              className="sf-header__icon-btn sf-header__icon-btn--bag"
              aria-label={
                cartCount > 0
                  ? `\u041a\u043e\u0440\u0437\u0438\u043d\u0430, \u0442\u043e\u0432\u0430\u0440\u043e\u0432: ${cartCount}`
                  : '\u041a\u043e\u0440\u0437\u0438\u043d\u0430'
              }
            >
              <BagIcon />
              {cartCount > 0 ? (
                <span className="sf-header__count" aria-hidden>
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              ) : null}
            </Link>
          </div>
        </div>

        <nav
          className="sf-header__nav sf-container-wide"
          aria-label={'\u041e\u0441\u043d\u043e\u0432\u043d\u044b\u0435 \u043a\u0430\u0442\u0435\u0433\u043e\u0440\u0438\u0438'}
        >
          {navItems.map((item) => {
            const target = navTrackTarget(item);
            return (
              <Link
                key={item.id}
                href={item.href}
                className={`sf-header__nav-link${item.accent ? ' sf-header__nav-link--accent' : ''}`}
                onClick={() => {
                  if (target) {
                    trackEvent('catalog_link', { target, placement: 'header_nav' });
                  }
                }}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <SiteMenu
        id={menuId}
        open={menuOpen}
        onClose={closeMenu}
        navItems={navItems}
        contacts={contacts}
        returnFocusRef={menuButtonRef}
      />
    </>
  );
}
