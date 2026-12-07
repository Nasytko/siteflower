import Link from 'next/link';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { TaxonomyKindTabs } from '@/components/admin/taxonomy-kind-tabs';
import { requireAdminPermission } from '@/lib/admin-page-auth';
import { TAXONOMY_KIND_META, TAXONOMY_KINDS } from '@/lib/admin-endpoints';

const HUB_LINKS = [
  {
    href: '/admin/catalog/flower-structure',
    title: 'Цветы',
    lead: 'Позиции для состава букета.',
  },
  {
    href: '/admin/catalog/packaging',
    title: 'Лента и упаковка',
    lead: 'Доплаты: название, цена, артикул.',
  },
  {
    href: '/admin/catalog/packaging/rose',
    title: 'Оформление роз',
    lead: 'Лента, упаковка и оттенки для роз.',
  },
  ...TAXONOMY_KINDS.map((kind) => ({
    href: `/admin/catalog/${kind}`,
    title: TAXONOMY_KIND_META[kind].title,
    lead: TAXONOMY_KIND_META[kind].lead,
  })),
  {
    href: '/admin/catalog/pages',
    title: 'Страницы каталога',
    lead: 'Разделы и тематические подборки.',
  },
] as const;

export default async function AdminCatalogDictionariesPage() {
  await requireAdminPermission('CATALOG_READ');

  return (
    <main id="main-content" className="space-y-6">
      <AdminPageHeader
        title="Справочники"
        tip="Сначала заведите цветы и упаковку здесь, затем выбирайте их в карточке товара."
        lead="Цветы, упаковка, поводы и получатели."
      />

      <TaxonomyKindTabs />

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {HUB_LINKS.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="admin-quick-link h-full">
              <span>
                <span className="block font-semibold">{item.title}</span>
                <span className="mt-0.5 block text-sm text-[var(--admin-muted)]">{item.lead}</span>
              </span>
              <span aria-hidden>→</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
