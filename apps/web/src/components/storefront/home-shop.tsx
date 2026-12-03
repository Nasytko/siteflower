import Image from 'next/image';
import Link from 'next/link';
import { yandexMapWidgetSrc, yandexRouteHref } from '@/lib/smart-nav';
import { LazyMap } from './lazy-map';
import { ArrowIcon, ClockIcon, PhoneIcon, PinIcon } from './site-icons';
import { TrackedLink } from './tracked-link';

type Props = {
  address: string | null;
  workingHours: string | null;
  phone: string | null;
  telHref: string | null;
  /** Real shop photo only; the block works without it. */
  photoUrl: string | null;
};

export function HomeShop({ address, workingHours, phone, telHref, photoUrl }: Props) {
  if (!address) return null;
  return (
    <section className="sf-home-section" aria-labelledby="shop-title">
      <div className="sf-container-wide">
        <h2 id="shop-title" className="sf-home-h2">
          Наш магазин
        </h2>
        <div className={`sf-shop ${photoUrl ? 'sf-shop--photo' : ''}`}>
          {photoUrl ? (
            <div className="sf-shop__photo">
              <Image
                src={photoUrl}
                alt="Магазин BUKET №1"
                fill
                loading="lazy"
                sizes="(max-width: 767px) 100vw, 33vw"
                className="object-cover"
              />
            </div>
          ) : null}
          <div className="sf-shop__info">
            <p className="sf-shop__row">
              <PinIcon />
              <span>{address}</span>
            </p>
            {workingHours ? (
              <p className="sf-shop__row">
                <ClockIcon />
                <span>Ежедневно {workingHours}</span>
              </p>
            ) : null}
            {telHref ? (
              <p className="sf-shop__row">
                <PhoneIcon />
                <TrackedLink
                  href={telHref}
                  track={{ event: 'contact_click', payload: { channel: 'phone', placement: 'shop' } }}
                >
                  {phone}
                </TrackedLink>
              </p>
            ) : null}
            <div className="sf-shop__actions">
              <TrackedLink
                href={yandexRouteHref(address)}
                className="sf-btn sf-btn--primary"
                track={{ event: 'contact_click', payload: { channel: 'route', placement: 'shop' } }}
              >
                Построить маршрут
              </TrackedLink>
              <Link href="/o-nas" className="sf-shop__more">
                О магазине
                <ArrowIcon />
              </Link>
            </div>
          </div>
          <LazyMap src={yandexMapWidgetSrc(address)} title={`Карта: ${address}`} />
        </div>
      </div>
    </section>
  );
}
