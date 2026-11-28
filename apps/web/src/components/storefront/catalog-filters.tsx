import Link from 'next/link';

/** Compact pager: Назад · ●1 · Вперед */
export function CatalogPager({
  page,
  totalPages,
  prevHref,
  nextHref,
}: {
  page: number;
  totalPages: number;
  prevHref: string | null;
  nextHref: string | null;
}) {
  if (totalPages <= 1) return null;

  return (
    <nav className="sf-pager" aria-label="Страницы каталога">
      {prevHref ? (
        <Link href={prevHref} className="sf-pager__nav" rel="prev">
          Назад
        </Link>
      ) : (
        <span className="sf-pager__nav opacity-40" aria-disabled>
          Назад
        </span>
      )}
      <span className="sf-pager__page" data-active="true" aria-current="page">
        {page}
      </span>
      {totalPages > 1 ? (
        <span className="sf-small text-muted">из {totalPages}</span>
      ) : null}
      {nextHref ? (
        <Link href={nextHref} className="sf-pager__nav" rel="next">
          Вперед
        </Link>
      ) : (
        <span className="sf-pager__nav opacity-40" aria-disabled>
          Вперед
        </span>
      )}
    </nav>
  );
}
