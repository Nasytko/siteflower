'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { trackEvent } from '@/lib/analytics';
import { readCart } from '@/lib/cart';
import { cartCompositionCount } from '@/lib/cart-labels';
import { BrandLogo } from './brand-logo';
import type { PrimaryNavItem } from './primary-nav';
import { BagIcon, ClockIcon, MenuIcon, PhoneIcon, PinIcon } from './site-icons';
import { SiteMenu, type SiteContacts } from './site-menu';

type Props = {
  addressLabel: string | null;
  contacts: SiteContacts;
  navItems: PrimaryNavItem[];
};

/** The two categories the storefront is paid to push. */
function navTrackTarget(item: PrimaryNavItem): 'roses' | 'bouquets' | null {
  if (item.id === 'rozy') return 'roses';
  if (item.id === 'bukety') return 'bouquets';
  return null;
}

/**
 * One buying row, one quiet rail:
 * - row: logo · menu · phone · cart — the cart is the only filled element
 * - rail (≥768px): category links, then the shop's address and hours as plain text
 * Favorites live in the menu drawer, so the row keeps a single emphasis.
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
            <span className="sf-header__menu-label">Меню</span>
          </button>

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
              href="/cart"
              className="sf-header__cart"
              aria-label={cartCount > 0 ? `Корзина, товаров: ${cartCount}` : 'Корзина'}
              onClick={() => trackEvent('catalog_link', { target: 'cart', placement: 'header' })}
            >
              <BagIcon />
              <span className="sf-header__cart-label">Корзина</span>
              {cartCount > 0 ? (
                <span className="sf-header__cart-count" aria-hidden>
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              ) : null}
            </Link>
          </div>
        </div>

        <div className="sf-header__rail sf-container-wide">
          <nav className="sf-header__nav" aria-label={'Основные категории'}>
            {navItems.map((item) => {
              const target = navTrackTarget(item);
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className={[
                    'sf-header__nav-link',
                    target ? 'sf-header__nav-link--primary' : null,
                    item.accent ? 'sf-header__nav-link--accent' : null,
                  ]
                    .filter(Boolean)
                    .join(' ')}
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

          <div className="sf-header__info">
            {contacts.workingHours ? (
              <span className="sf-header__info-item sf-header__hours">
                <ClockIcon />
                <span>
                  <span className="sf-header__hours-label">Сегодня:</span>
                  {contacts.workingHours}
                </span>
              </span>
            ) : null}
            {addressLabel ? (
              contacts.mapsHref ? (
                <a
                  href={contacts.mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sf-header__info-item sf-header__address"
                  title="Открыть в Яндекс Картах"
                >
                  <PinIcon />
                  <span>{addressLabel}</span>
                </a>
              ) : (
                <span className="sf-header__info-item sf-header__address">
                  <PinIcon />
                  <span>{addressLabel}</span>
                </span>
              )
            ) : null}
          </div>
        </div>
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
