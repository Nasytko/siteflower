import type { MediaRemotePattern } from './media-image-config';

/**
 * Security header table for the Next.js responses (consumed by next.config).
 *
 * CSP is staged on purpose. Next 16 ships the RSC payload as inline
 * `<script>` elements, so an enforced `script-src` would need nonces the config
 * `headers()` hook cannot mint. Therefore:
 *
 *  - enforced now: directives that cannot touch script/style loading
 *    (`object-src`, `base-uri`, `form-action`, `frame-ancestors`);
 *  - `Content-Security-Policy-Report-Only`: the fetch-policy that is meant to
 *    end up enforced, reported to `CSP_REPORT_PATH` until the reports are clean.
 *
 * Flip the staged policy to enforced by moving `reportOnlyCsp()` output into the
 * `Content-Security-Policy` header (see docs/security.md, wave 2).
 */

/**
 * Must stay outside `/api/`: nginx routes `location /api/` to the API container,
 * so an `/api/…` report URI would never reach this Next route handler.
 */
export const CSP_REPORT_PATH = '/csp-report';

/** Nothing in the app embeds our pages, and Yandex Maps is embedded by us. */
const EMBEDDABLE_FRAME_ORIGINS = [
  'https://yandex.by',
  'https://*.yandex.by',
  'https://yandex.ru',
  'https://*.yandex.ru',
] as const;

export type SecurityHeader = { key: string; value: string };
export type SecurityHeaderEntry = { source: string; headers: SecurityHeader[] };

/** Single entry: avoids relying on how the server merges duplicate header keys. */
export const SECURITY_HEADERS_SOURCE = '/:path*';

export function enforcedCsp(): string {
  return [
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/**
 * Browser-visible origins that `<img>`/`next/image` legitimately reach. Derived
 * from the same allowlist as `images.remotePatterns` so the two cannot drift.
 */
export function mediaOriginsFromPatterns(
  patterns: readonly MediaRemotePattern[],
): string[] {
  const origins = new Set<string>();
  for (const pattern of patterns) {
    const port = pattern.port ? `:${pattern.port}` : '';
    origins.add(`${pattern.protocol}://${pattern.hostname}${port}`);
  }
  return [...origins].sort();
}

export function reportOnlyCsp(mediaOrigins: readonly string[] = []): string {
  const imageSources = ["'self'", 'data:', 'blob:', ...mediaOrigins].join(' ');
  const frameSources = ["'self'", ...EMBEDDABLE_FRAME_ORIGINS].join(' ');
  return [
    "default-src 'self'",
    // Next inline bootstrap/RSC flight data; drop after adopting nonces.
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imageSources}`,
    "font-src 'self' data:",
    "connect-src 'self'",
    `frame-src ${frameSources}`,
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "form-action 'self'",
    "object-src 'none'",
    'report-uri ' + CSP_REPORT_PATH,
  ].join('; ');
}

export function permissionsPolicy(): string {
  // geolocation/accelerometer stay at their defaults: the Yandex Maps embed uses
  // them, and the default (`self`) already blocks third-party frames.
  return [
    'camera=()',
    'microphone=()',
    'usb=()',
    'midi=()',
    'payment=()',
    'display-capture=()',
    'interest-cohort=()',
  ].join(', ');
}

export function buildSecurityHeaderEntries(
  mediaOrigins: readonly string[] = [],
): SecurityHeaderEntry[] {
  return [
    {
      source: SECURITY_HEADERS_SOURCE,
      headers: [
        { key: 'Content-Security-Policy', value: enforcedCsp() },
        {
          key: 'Content-Security-Policy-Report-Only',
          value: reportOnlyCsp(mediaOrigins),
        },
        { key: 'Permissions-Policy', value: permissionsPolicy() },
      ],
    },
  ];
}
