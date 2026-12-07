/**
 * Redact sensitive path segments before logging or returning in error bodies.
 * Tracking bearer tokens live in `/orders/track/:token`; the Telegram Bot API
 * carries its token in the URL path (`/bot<id>:<secret>/sendMessage`), so any
 * future transport logging must not echo it either.
 */
export function sanitizeSensitiveUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  return (
    url
      .replace(/\/orders\/track\/[^/?#]+/gi, '/orders/track/[REDACTED]')
      .replace(/(api\.telegram\.org\/bot)[^/\s?#]+/gi, '$1[REDACTED]')
      // Token shape without the host (path-only log lines): numeric bot id + colon.
      .replace(/\/bot\d{5,}:[A-Za-z0-9_-]+/gi, '/bot[REDACTED]')
  );
}
