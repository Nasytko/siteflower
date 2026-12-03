import Image from 'next/image';
import { MIN_STEM_LINE_QUANTITY } from '@bouquet-one/contracts';
import { ArrowIcon, PhoneIcon, TelegramIcon } from './site-icons';
import { ScrollToLink, TrackedLink } from './tracked-link';

type Props = {
  h1: string;
  city: string;
  imageUrl: string;
  /** Anchor of the first product block. */
  productsAnchor: string;
  telegramUrl: string | null;
  telHref: string | null;
};

/** Compact static hero: one photo, SEO H1, commercial CTAs. */
export function HomeHero({ h1, city, imageUrl, productsAnchor, telegramUrl, telHref }: Props) {
  return (
    <section className="sf-hh" aria-labelledby="home-h1">
      <div className="sf-hh__grid sf-container-wide">
        <div className="sf-hh__copy">
          <p className="sf-hh__kicker">Цветочный бутик в {city}</p>
          <h1 id="home-h1" className="sf-hh__title">
            {h1}
          </h1>
          <p className="sf-hh__lead">
            Розы от {MIN_STEM_LINE_QUANTITY} штук и готовые букеты. Бесплатная доставка по {city}.
          </p>
          <div className="sf-hh__actions">
            <ScrollToLink targetId={productsAnchor} className="sf-btn sf-btn--primary">
              Выбрать букет
              <ArrowIcon />
            </ScrollToLink>
            {telegramUrl ? (
              <TrackedLink
                href={telegramUrl}
                className="sf-btn sf-btn--outline"
                track={{ event: 'contact_click', payload: { channel: 'telegram', placement: 'hero' } }}
              >
                <TelegramIcon />
                Написать флористу
              </TrackedLink>
            ) : telHref ? (
              <TrackedLink
                href={telHref}
                className="sf-btn sf-btn--outline"
                track={{ event: 'contact_click', payload: { channel: 'phone', placement: 'hero' } }}
              >
                <PhoneIcon />
                Позвонить нам
              </TrackedLink>
            ) : null}
          </div>
        </div>
        <div className="sf-hh__media">
          <Image
            src={imageUrl}
            alt="Букет роз BUKET №1"
            fill
            priority
            fetchPriority="high"
            sizes="(max-width: 767px) 100vw, (max-width: 1199px) 42vw, 420px"
            className="object-cover"
          />
        </div>
      </div>
    </section>
  );
}
