import { roleHasPermission } from '@bouquet-one/contracts';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { IntegrationActions } from '@/components/admin/integration-actions';
import { IntegrationEventsTable } from '@/components/admin/integration-events-table';
import { IntegrationStatusCards } from '@/components/admin/integration-status-cards';
import {
  fetchIntegrationEvents,
  fetchIntegrationStatus,
} from '@/lib/admin-integration-api';
import { requireAdminPermission } from '@/lib/admin-page-auth';

export default async function AdminIntegrationErpPage() {
  const me = await requireAdminPermission('INTEGRATION_READ');
  const [status, events] = await Promise.all([
    fetchIntegrationStatus(),
    fetchIntegrationEvents({ page: 1, pageSize: 30 }),
  ]);

  const canOperate = roleHasPermission(me.user.role, 'INTEGRATION_OPERATE');
  const canConfigure = roleHasPermission(me.user.role, 'INTEGRATION_CONFIGURE');

  return (
    <main id="main-content" className="space-y-8">
      <AdminPageHeader
        title="Синхронизация заказов"
        tip="ERP — учётная система. Здесь только очередь и повторы при ошибках. Состав заказа и сборка — в ERP."
        lead="Отправка заказов в учётную систему."
      />

      <IntegrationStatusCards status={status} />

      <IntegrationActions
        status={status}
        canOperate={canOperate}
        canConfigure={canConfigure}
      />

      <section className="admin-section">
        <h2 className="admin-section__title">Журнал отправки</h2>
        <p className="admin-section__lead">
          Если заказ «завис» — смотрите ошибку ниже и нажмите повтор. Телефоны и секреты скрыты.
        </p>
        <div className="admin-card">
          <IntegrationEventsTable
            items={events.items}
            total={events.total}
            canOperate={canOperate}
          />
        </div>
      </section>
    </main>
  );
}
