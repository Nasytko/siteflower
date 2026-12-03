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
  /** Short street line for the header. */
  addressLabel: string | null;
  contacts: SiteContacts;
  navItems: PrimaryNavItem[];
};

/**
 * One-row header: logo · «Меню» · address · hours · phone · favorites · cart.
 * Categories live in the left drawer, not in a second nav row.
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

          <div className="sf-header__info">
            {addressLabel ? (
              contacts.mapsHref ? (
                <a
                  href={contacts.mapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sf-header__info-item"
                  title="Открыть в Яндекс Картах"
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
                  <span className="sf-header__hours-label">Ежедневно</span>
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
                onClick={() => trackEvent('contact_click', { channel: 'phone', placement: 'header' })}
              >
                <PhoneIcon />
                <span>{contacts.phone}</span>
              </a>
            ) : null}
            <Link
              href="/favorites"
              className="sf-header__icon-btn sf-header__icon-btn--heart"
              aria-label="Избранное"
            >
              <HeartIcon />
            </Link>
            <Link
              href="/cart"
              className="sf-header__icon-btn sf-header__icon-btn--bag"
              aria-label={cartCount > 0 ? `Корзина, позиций: ${cartCount}` : 'Корзина'}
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
