import { validateCustomHref } from '@bouquet-one/contracts';

const FALLBACK = '/catalog/bouquets';

/** Defense-in-depth for CMS/admin-authored storefront links. */
export function safeStorefrontHref(
  href: string | null | undefined,
  fallback: string = FALLBACK,
): string {
  const raw = href?.trim();
  if (!raw) return fallback;
  return validateCustomHref(raw).ok ? raw : fallback;
}
