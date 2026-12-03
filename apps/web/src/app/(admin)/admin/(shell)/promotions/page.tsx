import Link from 'next/link';
import { roleHasPermission } from '@bouquet-one/contracts';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { PromotionsManager } from '@/components/admin/promotions-manager';
import { fetchPromotionRows } from '@/lib/admin-catalog-api';
import { requireAdminPermission } from '@/lib/admin-page-auth';

export default async function AdminPromotionsPage() {
  const me = await requireAdminPermission('CATALOG_READ');
  const rows = await fetchPromotionRows();

  return (
    <main id="main-content" className="space-y-6">
      <AdminPageHeader
        title="Акции"
        tip="Скидку задавайте здесь, не в карточке товара. Чтобы блок «Товары на акции» был на главной: товар опубликован, акция «На витрине», даты актуальны."
        lead="Скидки и сроки по товарам из каталога."
        actions={
          <Link href="/admin/catalog/products" className="admin-btn-ghost">
            К товарам
          </Link>
        }
      />
      <PromotionsManager
        initial={rows}
        canUpdate={roleHasPermission(me.user.role, 'CATALOG_UPDATE')}
      />
    </main>
  );
}
