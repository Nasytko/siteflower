import { notFound } from 'next/navigation';
import { roleHasPermission } from '@bouquet-one/contracts';
import { AdminApiError } from '@/lib/admin-api';
import { fetchProduct, fetchProductEditorPickers } from '@/lib/admin-catalog-api';
import { categoryPickerOptions } from '@/lib/admin-catalog-picker-labels';
import { requireAdminPermission } from '@/lib/admin-page-auth';
import { ProductEditor } from '@/components/admin/product-editor';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AdminProductEditPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const justCreated = sp.created === '1' || sp.created === 'true';
  const me = await requireAdminPermission('CATALOG_READ');

  const [product, structure] = await Promise.all([
    fetchProduct(id).catch((error) => {
      if (error instanceof AdminApiError && error.status === 404) notFound();
      throw error;
    }),
    fetchProductEditorPickers(),
  ]);

  return (
    <main id="main-content" className="space-y-6">
      <ProductEditor
        product={product}
        justCreated={justCreated}
        options={{
          categories: categoryPickerOptions(structure.categories),
        }}
        canUpdate={roleHasPermission(me.user.role, 'CATALOG_UPDATE')}
        canPublish={roleHasPermission(me.user.role, 'CATALOG_PUBLISH')}
        canDelete={roleHasPermission(me.user.role, 'CATALOG_DELETE')}
      />
    </main>
  );
}
