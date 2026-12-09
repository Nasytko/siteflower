import Link from 'next/link';
import type { ReactNode } from 'react';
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
  /** The shelf that came up empty must not be offered again. */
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

const NO_MATCH_TITLE = 'Фильтры строже наших флористов';

/**
 * The storefront's single «nothing matched» state. Pages roll a headline at render so a repeat
 * visit does not read like a server error; a block that embeds the scene (rose builder, homepage
 * shelf) keeps the fixed line, because it re-renders on the client and randomness there would
 * fight hydration.
 */
export function NoMatchState({
  actions,
  compact = false,
  title = NO_MATCH_TITLE,
  excludeHref = null,
}: {
  actions?: ReactNode;
  compact?: boolean;
  title?: string;
  excludeHref?: string | null;
}) {
  return (
    <StorefrontLost
      mark="vase"
      compact={compact}
      badge="ничего не подошло"
      kicker="0 совпадений"
      title={title}
      text="Ни одна позиция не подошла под выбранные условия. Сбросьте пару фильтров — подберём ближе."
      excludeHref={excludeHref}
      actions={actions}
    />
  );
}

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

  const ask = askHref ? (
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
  ) : null;

  if (filtered) {
    return (
      <NoMatchState
        excludeHref={currentPath}
        title={pickHeadline(FILTERED_HEADLINES)}
        actions={
          <>
            {clearHref ? (
              <Link href={clearHref} className="sf-btn sf-btn--primary">
                Сбросить фильтры
              </Link>
            ) : null}
            <Link href={bouquetsHref} className="sf-btn sf-btn--outline">
              Посмотреть букеты
            </Link>
            {ask}
          </>
        }
      />
    );
  }

  return (
    <StorefrontLost
      mark="vase"
      badge="пыльно, но красиво"
      kicker="0 товаров"
      title={pickHeadline(SHELF_HEADLINES)}
      text="Этой подборки сейчас нет в наличии: привезём в ближайшей поставке. А цветы, которые уже на полке, — вот они."
      excludeHref={currentPath}
      actions={
        <>
          <Link href={bouquetsHref} className="sf-btn sf-btn--primary">
            Посмотреть букеты
          </Link>
          {ask}
        </>
      }
    />
  );
}
