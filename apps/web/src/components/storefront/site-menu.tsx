'use client';

import Link from 'next/link';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { trackEvent } from '@/lib/analytics';
import { useFavorites } from './favorites-provider';
import { BrandLogo } from './brand-logo';
import type { PrimaryNavItem } from './primary-nav';
import {
  BouquetIcon,
  CardIcon,
  ChatIcon,
  ClockIcon,
  CloseIcon,
  FlowerIcon,
  GiftIcon,
  HeartIcon,
  HelpIcon,
  InstagramIcon,
  PhoneIcon,
  PinIcon,
  ShopIcon,
  StarIcon,
  TagIcon,
  TelegramIcon,
  TruckIcon,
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
  { href: '/dostavka', label: 'Доставка и оплата', tone: 'truck', icon: <TruckIcon /> },
  { href: '/o-nas', label: 'О магазине', tone: 'shop', icon: <ShopIcon /> },
  { href: '/#reviews', label: 'Отзывы', tone: 'star', icon: <StarIcon /> },
  { href: '/#faq', label: 'Частые вопросы', tone: 'help', icon: <HelpIcon /> },
  { href: '/kontakty', label: 'Контакты', tone: 'pin', icon: <PinIcon /> },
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

function navVisual(item: PrimaryNavItem): { tone: string; icon: ReactNode } {
  switch (item.id) {
    case 'rozy':
      return { tone: 'rose', icon: <FlowerIcon /> };
    case 'bukety':
      return { tone: 'bouquet', icon: <BouquetIcon /> };
    case 'podarki':
      return { tone: 'gift', icon: <GiftIcon /> };
    case 'otkrytki':
      return { tone: 'card', icon: <CardIcon /> };
    case 'akcii':
      return { tone: 'sale', icon: <TagIcon /> };
    default:
      return { tone: 'default', icon: <ChatIcon /> };
  }
}

/** Left drawer: catalog, info pages and shop contacts. */
export function SiteMenu({ id, open, onClose, navItems, contacts, returnFocusRef }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const favoriteCount = useFavorites().state.items.length;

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
            {navItems.map((item) => {
              const visual = navVisual(item);
              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className={`sf-menu__pill${item.accent ? ' sf-menu__pill--accent' : ''}`}
                    data-tone={visual.tone}
                    onClick={() => {
                      if (item.id === 'rozy') {
                        trackEvent('catalog_link', { target: 'roses', placement: 'menu' });
                      }
                      if (item.id === 'bukety') {
                        trackEvent('catalog_link', { target: 'bouquets', placement: 'menu' });
                      }
                      onClose();
                    }}
                  >
                    <span className="sf-menu__pill-icon" aria-hidden>
                      {visual.icon}
                    </span>
                    <span className="sf-menu__pill-label">{item.label}</span>
                  </Link>
                </li>
              );
            })}
            <li>
              <Link
                href="/favorites"
                className="sf-menu__pill sf-menu__pill--soft"
                data-tone="fav"
                onClick={() => {
                  trackEvent('favorites_open', { placement: 'menu' });
                  onClose();
                }}
              >
                <span className="sf-menu__pill-icon" aria-hidden>
                  <HeartIcon />
                </span>
                <span className="sf-menu__pill-label">Избранное</span>
                {favoriteCount > 0 ? (
                  <span className="sf-menu__pill-count">
                    {favoriteCount > 99 ? '99+' : favoriteCount}
                  </span>
                ) : null}
              </Link>
            </li>
          </ul>
        </nav>

        <nav className="sf-menu__section" aria-label="Информация">
          <p className="sf-menu__title">Покупателям</p>
          <ul className="sf-menu__info">
            {INFO_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="sf-menu__pill sf-menu__pill--soft"
                  data-tone={link.tone}
                  onClick={onClose}
                >
                  <span className="sf-menu__pill-icon" aria-hidden>
                    {link.icon}
                  </span>
                  <span className="sf-menu__pill-label">{link.label}</span>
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
              <span className="sf-menu__contact-icon sf-menu__contact-icon--phone" aria-hidden>
                <PhoneIcon />
              </span>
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
                <span className="sf-menu__contact-icon sf-menu__contact-icon--pin" aria-hidden>
                  <PinIcon />
                </span>
                {contacts.address}
              </a>
            ) : (
              <p className="sf-menu__contact">
                <span className="sf-menu__contact-icon sf-menu__contact-icon--pin" aria-hidden>
                  <PinIcon />
                </span>
                {contacts.address}
              </p>
            )
          ) : null}
          {contacts.workingHours ? (
            <p className="sf-menu__contact">
              <span className="sf-menu__contact-icon sf-menu__contact-icon--clock" aria-hidden>
                <ClockIcon />
              </span>
              Ежедневно {contacts.workingHours}
            </p>
          ) : null}
          {contacts.telegramUrl || contacts.instagramUrl ? (
            <ul className="sf-menu__socials" aria-label="Мы в соцсетях">
              {contacts.telegramUrl ? (
                <li>
                  <a
                    href={contacts.telegramUrl}
                    className="sf-social-btn sf-social-btn--telegram"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Telegram"
                    onClick={() =>
                      trackEvent('contact_click', { channel: 'telegram', placement: 'menu' })
                    }
                  >
                    <TelegramIcon />
                  </a>
                </li>
              ) : null}
              {contacts.instagramUrl ? (
                <li>
                  <a
                    href={contacts.instagramUrl}
                    className="sf-social-btn sf-social-btn--instagram"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Instagram"
                  >
                    <InstagramIcon />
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
