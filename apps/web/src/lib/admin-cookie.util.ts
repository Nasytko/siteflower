import { ADMIN_SESSION_COOKIE } from '@bouquet-one/contracts';

/** Forward only the admin session cookie to Nest — never the full browser cookie jar. */
export function buildAdminCookieHeader(
  entries: Array<{ name: string; value: string }>,
): string | undefined {
  const session = entries.find((entry) => entry.name === ADMIN_SESSION_COOKIE);
  if (!session?.value) return undefined;
  return `${ADMIN_SESSION_COOKIE}=${session.value}`;
}

/**
 * Post-login redirect target. Only same-origin `/admin` paths —
 * rejects `/administrator`, `//…`, encoded tricks, and query/hash injection.
 */
export function safeAdminNextPath(raw: string | null | undefined): string {
  const fallback = '/admin';
  if (raw == null) return fallback;
  const next = raw.trim();
  if (!next) return fallback;
  if (next.includes('\\') || next.includes('@') || next.includes('\\u')) return fallback;
  if (next.includes('?') || next.includes('#') || next.includes('%')) return fallback;
  if (next === '/admin') return next;
  if (!next.startsWith('/admin/')) return fallback;
  if (next.startsWith('//')) return fallback;
  return next;
}
