import { roleHasPermission, type HomepageConfigAdminDto } from '@bouquet-one/contracts';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { HeroSlidesManager } from '@/components/admin/hero-slides-manager';
import { adminFetch } from '@/lib/admin-api';
import { adminEndpoints } from '@/lib/admin-endpoints';
import { requireAdminPermission } from '@/lib/admin-page-auth';

export const dynamic = 'force-dynamic';

export default async function AdminHeroSlidesPage() {
  const me = await requireAdminPermission('CONTENT_READ');
  const homepage = await adminFetch<HomepageConfigAdminDto>(adminEndpoints.homepage);

  return (
    <main id="main-content" className="space-y-6">
      <AdminPageHeader
        title="Фото на главной"
        tip="Это фон большого блока вверху главной. Текст заголовка меняйте в «Диагностика SEO» → SEO главной (поле H1)."
        lead="Одно фото для фона героя на сайте."
      />
      <HeroSlidesManager
        initial={homepage}
        canUpdate={roleHasPermission(me.user.role, 'CONTENT_UPDATE')}
      />
    </main>
  );
}
