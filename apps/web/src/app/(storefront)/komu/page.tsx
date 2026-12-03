import type { Metadata } from 'next';
import { TaxonomyHub } from '@/components/storefront/taxonomy-hub';
import { listRecipients } from '@/lib/public-api';
import { buildPageMetadata } from '@/lib/seo/metadata';

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata({
    title: 'Кому',
    description: 'Букеты маме, жене, любимой, коллеге и другим — доставка по Гродно.',
    path: '/komu',
  });
}

export default async function RecipientsHubPage() {
  const recipients = await listRecipients().catch(() => []);

  return (
    <TaxonomyHub
      title="Кому"
      description="Подберите букет под получателя — готовые подборки уже собраны."
      pathPrefix="/komu"
      items={recipients}
      emptyMessage="Подборки по получателям скоро появятся."
    />
  );
}
