import { roleHasPermission } from '@bouquet-one/contracts';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { PackagingAddonsManager } from '@/components/admin/packaging-addons-manager';
import { TaxonomyKindTabs } from '@/components/admin/taxonomy-kind-tabs';
import { fetchPackagingAddons } from '@/lib/admin-catalog-api';
import { requireAdminPermission } from '@/lib/admin-page-auth';

export default async function AdminPackagingDictionaryPage() {
  const me = await requireAdminPermission('CATALOG_READ');
  const items = await fetchPackagingAddons(true);

  return (
    <main id="main-content" className="space-y-6">
      <AdminPageHeader
        title="Лента и упаковка"
        tip="Первая активная лента и первая активная упаковка автоматически выдаются каждой розе — настраивать товар больше не нужно. Здесь задают артикул ERP, цвета и цену (или диапазон цен). Отключите позицию — розы возьмут следующую по порядку."
        lead="Справочник оформления роз: цена, артикул, цвета."
      />
      <TaxonomyKindTabs />
      <PackagingAddonsManager
        initialItems={items}
        canCreate={roleHasPermission(me.user.role, 'CATALOG_CREATE')}
        canUpdate={roleHasPermission(me.user.role, 'CATALOG_UPDATE')}
      />
    </main>
  );
}
