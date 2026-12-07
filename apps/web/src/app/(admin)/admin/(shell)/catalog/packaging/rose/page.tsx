import { roleHasPermission } from '@bouquet-one/contracts';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { PackagingAddonsManager } from '@/components/admin/packaging-addons-manager';
import { TaxonomyKindTabs } from '@/components/admin/taxonomy-kind-tabs';
import { fetchPackagingAddons } from '@/lib/admin-catalog-api';
import { requireAdminPermission } from '@/lib/admin-page-auth';

export default async function AdminRoseDecorationPage() {
  const me = await requireAdminPermission('CATALOG_READ');
  const items = await fetchPackagingAddons(true);

  return (
    <main id="main-content" className="space-y-6">
      <AdminPageHeader
        title="Оформление роз"
        tip="Два взаимоисключающих варианта: лента (обязательная по умолчанию) или упаковка, где лента уже включена. Оттенки подбираются здесь же — цена от оттенка не меняется."
        lead="Лента, упаковка и оттенки для букетов из роз."
      />
      <TaxonomyKindTabs />
      <PackagingAddonsManager
        initialItems={items}
        canCreate={roleHasPermission(me.user.role, 'CATALOG_CREATE')}
        canUpdate={roleHasPermission(me.user.role, 'CATALOG_UPDATE')}
        decorationOnly
      />
    </main>
  );
}
