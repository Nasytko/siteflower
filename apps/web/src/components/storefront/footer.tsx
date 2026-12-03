import Link from 'next/link';
import type { LegalSellerPublicDto } from '@bouquet-one/contracts';
import { BrandLogo } from './brand-logo';
import { FooterGroup } from './footer-group';
import type { SiteContacts } from './site-menu';
import { ClockIcon, InstagramIcon, PhoneIcon, PinIcon, TelegramIcon } from './site-icons';

type Props = {
  brandName: string;
  aboutSummary: string | null;
  contacts: SiteContacts;
  seller?: LegalSellerPublicDto | null;
  /** When false, hide «Акции» — no live promotional products. */
  showPromotions?: boolean;
};

const CATALOG_LINKS = [
  { href: '/catalog/roses', label: 'Розы' },
  { href: '/catalog/bouquets', label: 'Букеты' },
  { href: '/catalog/gifts', label: 'Подарки' },
  { href: '/catalog/otkrytki', label: 'Открытки' },
  { href: '/akcii', label: 'Акции' },
] as const;

const BUYER_LINKS = [
  { href: '/dostavka', label: 'Доставка и оплата' },
  { href: '/vozvrat', label: 'Возврат и отмена' },
  { href: '/#faq', label: 'Частые вопросы' },
  { href: '/#reviews', label: 'Отзывы' },
] as const;

const SHOP_LINKS = [
  { href: '/o-nas', label: 'О магазине' },
  { href: '/kontakty', label: 'Контакты и реквизиты' },
] as const;

export function StorefrontFooter({
  brandName,
  aboutSummary,
  contacts,
  seller = null,
  showPromotions = true,
}: Props) {
  const year = new Date().getFullYear();
  const legalName = seller?.legalName?.trim() || null;
  const unp = seller?.unp?.trim() || null;
  const catalogLinks = showPromotions
    ? CATALOG_LINKS
    : CATALOG_LINKS.filter((link) => link.href !== '/akcii');

  return (
    <footer className="sf-foot mt-auto">
      <div className="sf-foot__grid sf-container-wide">
        <div className="sf-foot__brand">
          <BrandLogo tone="light" />
          {aboutSummary ? <p className="sf-foot__about">{aboutSummary}</p> : null}
          {contacts.telegramUrl || contacts.instagramUrl ? (
            <ul className="sf-foot__socials" aria-label="Мы в соцсетях">
              {contacts.telegramUrl ? (
                <li>
                  <a
                    href={contacts.telegramUrl}
                    className="sf-social-btn sf-social-btn--telegram"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Telegram"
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

        <FooterGroup title="Каталог">
          <LinkList links={catalogLinks} />
        </FooterGroup>
        <FooterGroup title="Покупателям">
          <LinkList links={BUYER_LINKS} />
        </FooterGroup>
        <FooterGroup title="О магазине">
          <LinkList links={SHOP_LINKS} />
        </FooterGroup>
        <FooterGroup title="Контакты">
          <ul className="sf-foot__contacts">
            {contacts.telHref ? (
              <li>
                <a href={contacts.telHref} className="sf-foot__phone">
                  <PhoneIcon />
                  {contacts.phone}
                </a>
              </li>
            ) : null}
            {contacts.telegramUrl ? (
              <li>
                <a href={contacts.telegramUrl} target="_blank" rel="noopener noreferrer">
                  <TelegramIcon />
                  Telegram
                </a>
              </li>
            ) : null}
            {contacts.address ? (
              <li>
                {contacts.mapsHref ? (
                  <a href={contacts.mapsHref} target="_blank" rel="noopener noreferrer">
                    <PinIcon />
                    {contacts.address}
                  </a>
                ) : (
                  <span>
                    <PinIcon />
                    {contacts.address}
                  </span>
                )}
              </li>
            ) : null}
            {contacts.workingHours ? (
              <li>
                <span>
                  <ClockIcon />
                  Ежедневно {contacts.workingHours}
                </span>
              </li>
            ) : null}
          </ul>
        </FooterGroup>
      </div>

      <div className="sf-foot__legal">
        <div className="sf-foot__legal-row sf-container-wide">
          <p>
            © {year} {brandName}
            {legalName ? ` · ${legalName}` : null}
            {unp ? ` · УНП ${unp}` : null}
          </p>
          <ul className="sf-foot__docs">
            <li>
              <Link href="/privacy">Политика обработки персональных данных</Link>
            </li>
            <li>
              <Link href="/oferta">Договор публичной оферты</Link>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}

function LinkList({ links }: { links: ReadonlyArray<{ href: string; label: string }> }) {
  return (
    <ul className="sf-foot__links">
      {links.map((link) => (
        <li key={link.href}>
          <Link href={link.href}>{link.label}</Link>
        </li>
      ))}
    </ul>
  );
}
