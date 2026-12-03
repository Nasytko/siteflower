import { notFound } from 'next/navigation';
import { roleHasPermission } from '@bouquet-one/contracts';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { TaxonomyCrud } from '@/components/admin/taxonomy-crud';
import { TaxonomyKindTabs } from '@/components/admin/taxonomy-kind-tabs';
import { fetchTaxonomy } from '@/lib/admin-catalog-api';
import { isTaxonomyKind, TAXONOMY_KIND_META } from '@/lib/admin-endpoints';
import { requireAdminPermission } from '@/lib/admin-page-auth';

type Props = { params: Promise<{ kind: string }> };

const KIND_TIPS: Record<string, string> = {
  holidays: 'Ставятся в карточке товара и открывают страницы /k-prazdniku/… на сайте.',
  occasions: 'Ставятся в карточке товара и открывают страницы /povod/… на сайте.',
  recipients: 'Ставятся в карточке товара и в фильтрах «Кому».',
};

export default async function CatalogDictionaryPage({ params }: Props) {
  const { kind } = await params;
  if (!isTaxonomyKind(kind)) {
    notFound();
  }

  const me = await requireAdminPermission('CATALOG_READ');
  const items = await fetchTaxonomy(kind);
  const meta = TAXONOMY_KIND_META[kind];

  return (
    <main id="main-content" className="space-y-6">
      <AdminPageHeader title={meta.title} tip={KIND_TIPS[kind]} lead={meta.lead} />

      <TaxonomyKindTabs />

      <TaxonomyCrud
        meta={meta}
        initial={items}
        canCreate={roleHasPermission(me.user.role, 'CATALOG_CREATE')}
        canUpdate={roleHasPermission(me.user.role, 'CATALOG_UPDATE')}
      />
    </main>
  );
}
