'use client';

import Link from 'next/link';
import { useEffect, useRef, type RefObject } from 'react';
import { trackEvent } from '@/lib/analytics';
import { BrandLogo } from './brand-logo';
import type { PrimaryNavItem } from './primary-nav';
import {
  ClockIcon,
  CloseIcon,
  InstagramIcon,
  PhoneIcon,
  PinIcon,
  TelegramIcon,
} from './site-icons';

export type SiteContacts = {
  phone: string | null;
  telHref: string | null;
  address: string | null;
  mapsHref: string | null;
  workingHours: string | null;
  telegramUrl: string | null;
  instagramUrl: string | null;
};

const INFO_LINKS = [
  { href: '/dostavka', label: 'Доставка и оплата' },
  { href: '/o-nas', label: 'О магазине' },
  { href: '/#reviews', label: 'Отзывы' },
  { href: '/#faq', label: 'Частые вопросы' },
  { href: '/kontakty', label: 'Контакты' },
] as const;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

type Props = {
  id: string;
  open: boolean;
  onClose: () => void;
  navItems: PrimaryNavItem[];
  contacts: SiteContacts;
  /** Focus returns here after closing. */
  returnFocusRef: RefObject<HTMLElement | null>;
};

/** Left drawer: catalog, info pages and shop contacts. */
export function SiteMenu({ id, open, onClose, navItems, contacts, returnFocusRef }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const returnTo = returnFocusRef.current;
    const { body, documentElement } = document;
    const prevOverflow = body.style.overflow;
    const prevPadding = body.style.paddingRight;
    const scrollbar = window.innerWidth - documentElement.clientWidth;
    body.style.overflow = 'hidden';
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panelRef.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      body.style.overflow = prevOverflow;
      body.style.paddingRight = prevPadding;
      returnTo?.focus();
    };
  }, [open, onClose, returnFocusRef]);

  if (!open) return null;

  return (
    <div className="sf-menu" role="presentation">
      <button
        type="button"
        className="sf-menu__overlay"
        aria-label="Закрыть меню"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        id={id}
        className="sf-menu__panel"
        role="dialog"
        aria-modal="true"
        aria-label="Меню"
      >
        <div className="sf-menu__top">
          <BrandLogo tone="light" />
          <button
            ref={closeRef}
            type="button"
            className="sf-menu__close"
            aria-label="Закрыть меню"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        <nav className="sf-menu__section" aria-label="Каталог">
          <p className="sf-menu__title">Каталог</p>
          <ul className="sf-menu__catalog">
            {navItems.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className={`sf-menu__link ${item.accent ? 'sf-menu__link--accent' : ''}`}
                  onClick={() => {
                    if (item.id === 'rozy') trackEvent('catalog_link', { target: 'roses', placement: 'menu' });
                    if (item.id === 'bukety') trackEvent('catalog_link', { target: 'bouquets', placement: 'menu' });
                    onClose();
                  }}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav className="sf-menu__section" aria-label="Информация">
          <p className="sf-menu__title">Покупателям</p>
          <ul className="sf-menu__info">
            {INFO_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="sf-menu__sublink" onClick={onClose}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="sf-menu__section sf-menu__contacts">
          <p className="sf-menu__title">Контакты</p>
          {contacts.telHref ? (
            <a
              href={contacts.telHref}
              className="sf-menu__phone"
              onClick={() => trackEvent('contact_click', { channel: 'phone', placement: 'menu' })}
            >
              <PhoneIcon />
              {contacts.phone}
            </a>
          ) : null}
          {contacts.address ? (
            contacts.mapsHref ? (
              <a
                href={contacts.mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="sf-menu__contact"
              >
                <PinIcon />
                {contacts.address}
              </a>
            ) : (
              <p className="sf-menu__contact">
                <PinIcon />
                {contacts.address}
              </p>
            )
          ) : null}
          {contacts.workingHours ? (
            <p className="sf-menu__contact">
              <ClockIcon />
              Ежедневно {contacts.workingHours}
            </p>
          ) : null}
          {contacts.telegramUrl || contacts.instagramUrl ? (
            <ul className="sf-menu__socials">
              {contacts.telegramUrl ? (
                <li>
                  <a
                    href={contacts.telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      trackEvent('contact_click', { channel: 'telegram', placement: 'menu' })
                    }
                  >
                    <TelegramIcon />
                    Telegram
                  </a>
                </li>
              ) : null}
              {contacts.instagramUrl ? (
                <li>
                  <a href={contacts.instagramUrl} target="_blank" rel="noopener noreferrer">
                    <InstagramIcon />
                    Instagram
                  </a>
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}
