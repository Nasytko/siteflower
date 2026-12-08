import Link from 'next/link';
import { PhoneIcon, TelegramIcon } from './site-icons';
import { TrackedLink } from './tracked-link';
import { pickHeadline, StorefrontLost } from './storefront-lost';

type Props = {
  /** When filters emptied the list — offer reset instead of only “empty shelf”. */
  filtered?: boolean;
  clearHref?: string | null;
  telegramUrl?: string | null;
  telHref?: string | null;
  /** Primary escape hatch; defaults to bouquets. */
  bouquetsHref?: string;
  /** The shelf that came up empty must not be offered again in the rail. */
  currentPath?: string | null;
};

const SHELF_HEADLINES = [
  'Полка как раз выдохлась',
  'Вазу поставили, цветов ещё нет',
  'Флористы перешивают ленты',
  'Срезали раньше, чем успели снять',
  'Здесь скоро будет очень красиво',
] as const;

const FILTERED_HEADLINES = [
  'Фильтры строже наших флористов',
  'Под такие условия пусто',
  'Слишком точно искали',
  'Такого букета ещё не собирали',
] as const;

/**
 * Catalog shelf with no products: the shared lost-scene (empty cone + drifting petals) with the
 * actions a stuck visitor actually needs — reset the filters, jump to a shelf that has stock,
 * or ask a florist to gather it by hand.
 */
export function CatalogEmptyState({
  filtered = false,
  clearHref = null,
  telegramUrl = null,
  telHref = null,
  bouquetsHref = '/catalog/bouquets',
  currentPath = null,
}: Props) {
  const askHref = telegramUrl || telHref;
  const askChannel = telegramUrl ? 'telegram' : 'phone';

  return (
    <StorefrontLost
      mark="vase"
      badge={filtered ? 'ничего не подошло' : 'пыльно, но красиво'}
      kicker={filtered ? '0 совпадений' : '0 товаров'}
      title={pickHeadline(filtered ? FILTERED_HEADLINES : SHELF_HEADLINES)}
      text={
        filtered
          ? 'Ни одна позиция не подошла под выбранные условия. Сбросьте пару фильтров — подберём ближе.'
          : 'Этой подборки сейчас нет в наличии: привезём в ближайшей поставке. А цветы, которые уже на полке, — вот они.'
      }
      excludeHref={currentPath}
      actions={
        <>
          {filtered && clearHref ? (
            <Link href={clearHref} className="sf-btn sf-btn--primary">
              Сбросить фильтры
            </Link>
          ) : null}
          <Link href={bouquetsHref} className="sf-btn sf-btn--outline">
            Посмотреть букеты
          </Link>
          {askHref ? (
            <TrackedLink
              href={askHref}
              className="sf-lost__ask"
              track={{
                event: 'contact_click',
                payload: { channel: askChannel, placement: 'catalog_empty' },
              }}
            >
              {telegramUrl ? <TelegramIcon /> : <PhoneIcon />}
              Спросить флориста
            </TrackedLink>
          ) : null}
        </>
      }
    />
  );
}
