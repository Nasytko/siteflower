import Image from 'next/image';
import Link from 'next/link';
import { PhoneIcon, TelegramIcon } from './site-icons';
import { TrackedLink } from './tracked-link';

type Props = {
  /** When filters emptied the list — show reset instead of only “empty shelf”. */
  filtered?: boolean;
  clearHref?: string | null;
  telegramUrl?: string | null;
  telHref?: string | null;
  /** Primary escape hatch; defaults to bouquets. */
  bouquetsHref?: string;
};

/**
 * Warm empty state for catalog / taxonomy landings with no products.
 * Illustration is cropped to the puppy; copy and CTAs are real HTML.
 */
export function CatalogEmptyState({
  filtered = false,
  clearHref = null,
  telegramUrl = null,
  telHref = null,
  bouquetsHref = '/catalog/bouquets',
}: Props) {
  const askHref = telegramUrl || telHref;
  const askChannel = telegramUrl ? 'telegram' : 'phone';

  return (
    <section className="sf-empty" aria-labelledby="catalog-empty-title">
      <div className="sf-empty__media">
        <Image
          src="/illustrations/catalog-empty.jpg"
          alt=""
          fill
          sizes="(max-width: 767px) 100vw, 48vw"
          className="sf-empty__photo object-cover"
        />
      </div>

      <div className="sf-empty__copy">
        <p className="sf-empty__kicker" aria-hidden>
          ✦
        </p>
        <h2 id="catalog-empty-title" className="sf-empty__title">
          Упс… Красота ещё в пути!
        </h2>
        <p className="sf-empty__text">
          {filtered
            ? 'По выбранным фильтрам пока пусто. Сбросьте условия или посмотрите готовые букеты.'
            : 'Наши флористы уже готовят что-то прекрасное. Скоро здесь появятся новинки.'}
        </p>

        <div className="sf-empty__actions">
          {filtered && clearHref ? (
            <Link href={clearHref} className="sf-btn sf-btn--primary">
              Сбросить фильтры
            </Link>
          ) : (
            <Link href={bouquetsHref} className="sf-btn sf-btn--primary">
              Посмотреть букеты
            </Link>
          )}
          {askHref ? (
            <TrackedLink
              href={askHref}
              className="sf-empty__ask"
              track={{
                event: 'contact_click',
                payload: { channel: askChannel, placement: 'catalog_empty' },
              }}
            >
              {telegramUrl ? <TelegramIcon /> : <PhoneIcon />}
              Спросить флориста
            </TrackedLink>
          ) : null}
          {filtered ? (
            <Link href={bouquetsHref} className="sf-empty__ask sf-empty__ask--muted">
              Посмотреть букеты
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
