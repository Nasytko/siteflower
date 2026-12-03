import { roleHasPermission } from '@bouquet-one/contracts';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { CatalogPagesManager } from '@/components/admin/catalog-pages-manager';
import { requireAdminPermission } from '@/lib/admin-page-auth';

export default async function AdminCatalogPagesPage() {
  const me = await requireAdminPermission('CATALOG_READ');

  return (
    <main id="main-content" className="space-y-6">
      <AdminPageHeader
        title="Страницы каталога"
        tip="Системные (букеты, розы, подарки) нельзя удалить — только тексты. «Из роз» — только розы; «с розами» — розы плюс другие цветы. Черновики на сайте не видны."
        lead="Разделы каталога и тематические подборки. Товары попадают сами по правилам."
      />
      <CatalogPagesManager
        canCreate={roleHasPermission(me.user.role, 'CATALOG_CREATE')}
        canUpdate={roleHasPermission(me.user.role, 'CATALOG_UPDATE')}
        canPublish={roleHasPermission(me.user.role, 'CATALOG_PUBLISH')}
      />
    </main>
  );
}
