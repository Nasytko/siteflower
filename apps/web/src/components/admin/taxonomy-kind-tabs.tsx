'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/admin/catalog/dictionaries', title: 'Обзор', match: (p: string) => p === '/admin/catalog/dictionaries' },
  {
    href: '/admin/catalog/flower-structure',
    title: 'Цветы',
    match: (p: string) => p === '/admin/catalog/flower-structure' || p.startsWith('/admin/catalog/flower-structure/'),
  },
  {
    href: '/admin/catalog/packaging',
    title: 'Лента и упаковка',
    match: (p: string) =>
      p === '/admin/catalog/packaging' || p.startsWith('/admin/catalog/packaging/'),
  },
  {
    href: '/admin/catalog/pages',
    title: 'Страницы каталога',
    match: (p: string) =>
      p === '/admin/catalog/pages' ||
      p.startsWith('/admin/catalog/pages/') ||
      p === '/admin/catalog/categories' ||
      p.startsWith('/admin/catalog/categories/'),
  },
] as const;

export function TaxonomyKindTabs() {
  const pathname = usePathname();

  return (
    <nav aria-label="Справочники каталога" className="admin-tabs">
      <ul className="admin-tabs__list">
        {TABS.map((tab) => {
          const active = tab.match(pathname);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                className={`admin-tabs__link ${active ? 'admin-tabs__link--active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                {tab.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
