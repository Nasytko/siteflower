import Image from 'next/image';
import Link from 'next/link';
import { CATALOG_HUB_TILES, type CatalogHubTile } from '@/lib/catalog-hub';
import { ArrowOutIcon, PhoneIcon, TelegramIcon } from './site-icons';
import { TrackedLink } from './tracked-link';

export type CatalogHubImageMap = Record<string, string | null | undefined>;

type Props = {
  /** Prefer a live product photo per category slug; fall back to static art. */
  images?: CatalogHubImageMap;
  telegramUrl: string | null;
  telHref: string | null;
};

function tileImage(tile: CatalogHubTile, images?: CatalogHubImageMap): string {
  const live = images?.[tile.slug]?.trim();
  return live || tile.fallbackImage;
}

function CategoryCard({
  tile,
  imageUrl,
}: {
  tile: CatalogHubTile;
  imageUrl: string;
}) {
  const href = `/catalog/${tile.slug}`;
  return (
    <Link
      href={href}
      className={`sf-ch__card sf-ch__card--${tile.kind}`}
      aria-label={tile.title}
    >
      <span className="sf-ch__media">
        <Image
          src={imageUrl}
          alt={tile.imageAlt}
          fill
          sizes={
            tile.kind === 'featured'
              ? '(max-width: 767px) 50vw, (max-width: 1199px) 45vw, 560px'
              : '(max-width: 767px) 50vw, (max-width: 1199px) 160px, 180px'
          }
          className="sf-ch__photo object-cover"
        />
      </span>
      <span className="sf-ch__body">
        <span className="sf-ch__title-row">
          <span className="sf-ch__title">{tile.title}</span>
          <span className="sf-ch__arrow" aria-hidden>
            <ArrowOutIcon />
          </span>
        </span>
        <span className="sf-ch__lead">{tile.lead}</span>
      </span>
    </Link>
  );
}

/** Visual catalog index: categories + florist CTA. */
export function CatalogHub({ images, telegramUrl, telHref }: Props) {
  const featured = CATALOG_HUB_TILES.filter((tile) => tile.kind === 'featured');
  const compact = CATALOG_HUB_TILES.filter((tile) => tile.kind === 'compact');
  const askHref = telegramUrl || telHref;
  const askChannel = telegramUrl ? 'telegram' : 'phone';

  return (
    <div className="sf-ch">
      <nav className="sf-ch__cats" aria-label="Разделы каталога">
        <div className="sf-ch__row sf-ch__row--featured">
          {featured.map((tile) => (
            <CategoryCard key={tile.slug} tile={tile} imageUrl={tileImage(tile, images)} />
          ))}
        </div>
        <div className="sf-ch__row sf-ch__row--compact">
          {compact.map((tile) => (
            <CategoryCard key={tile.slug} tile={tile} imageUrl={tileImage(tile, images)} />
          ))}
        </div>
      </nav>

      {askHref ? (
        <section className="sf-ch__help" aria-labelledby="catalog-help-title">
          <div className="sf-ch__help-copy">
            <h2 id="catalog-help-title" className="sf-ch__help-title">
              Не знаете, что выбрать?
            </h2>
            <p className="sf-ch__help-text">Наш флорист поможет подобрать букет</p>
          </div>
          <TrackedLink
            href={askHref}
            className="sf-btn sf-btn--primary"
            track={{
              event: 'contact_click',
              payload: { channel: askChannel, placement: 'catalog_hub' },
            }}
          >
            {telegramUrl ? <TelegramIcon /> : <PhoneIcon />}
            Спросить флориста
          </TrackedLink>
        </section>
      ) : null}
    </div>
  );
}
