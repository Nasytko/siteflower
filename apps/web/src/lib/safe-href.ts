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

/**
 * Same allowlist for optional CMS links that disappear when invalid.
 * Applied where storefront settings are read, so every `href` sink is vetted
 * even if a row predates API-side validation.
 */
export function safeOptionalStorefrontHref(href: string | null | undefined): string | null {
  const raw = href?.trim();
  if (!raw) return null;
  return validateCustomHref(raw).ok ? raw : null;
}
