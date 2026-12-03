import { roleHasPermission, type StorefrontSettingsAdminDto } from '@bouquet-one/contracts';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { StorefrontSettingsManager } from '@/components/admin/storefront-settings-manager';
import { adminFetch } from '@/lib/admin-api';
import { adminEndpoints } from '@/lib/admin-endpoints';
import { requireAdminPermission } from '@/lib/admin-page-auth';

export default async function AdminStorefrontSettingsPage() {
  const me = await requireAdminPermission('CONTENT_READ');
  const settings = await adminFetch<StorefrontSettingsAdminDto>(adminEndpoints.storefrontSettings);

  return (
    <main id="main-content" className="space-y-6">
      <AdminPageHeader
        title="Настройки магазина"
        tip="Эти контакты показываются в шапке и кнопках связи. Пустое поле скрывает канал."
        lead="Телефон, Telegram и Instagram."
      />
      <StorefrontSettingsManager
        initial={settings}
        canUpdate={roleHasPermission(me.user.role, 'CONTENT_UPDATE')}
      />
    </main>
  );
}
