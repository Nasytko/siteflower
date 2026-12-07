/**
 * CSP report triage summary.
 *
 * Reports are unauthenticated browser POSTs, so the shape is treated as hostile
 * input: only a few whitelisted fields survive, every URI loses its query and
 * fragment (tracking tokens and cart data live there), and `script-sample` /
 * `referrer` / `original-policy` are dropped outright — they can carry page
 * content and are useless for triage.
 */

export type CspReportSummary = {
  document: string;
  directive: string;
  blocked: string;
  status?: number;
};

const MAX_REPORTS = 5;
const MAX_URI_LENGTH = 300;

/**
 * Fixed-window limiter for the unauthenticated report sink.
 *
 * One in-process Map per Next container, no Redis: the point is to bound how much
 * work and how many log lines one client can force out of the storefront, not to
 * meter traffic precisely. `maxKeys` keeps the Map itself from becoming the DoS.
 */
export const CSP_REPORT_WINDOW_MS = 60_000;
export const CSP_REPORT_WINDOW_MAX = 30;
const MAX_TRACKED_CLIENTS = 1024;

export type RateLimiter = {
  allow(key: string, nowMs?: number): boolean;
  tracked(): number;
};

export function createRateLimiter(
  options: { windowMs?: number; max?: number; maxKeys?: number } = {},
): RateLimiter {
  const windowMs = options.windowMs ?? CSP_REPORT_WINDOW_MS;
  const max = options.max ?? CSP_REPORT_WINDOW_MAX;
  const maxKeys = options.maxKeys ?? MAX_TRACKED_CLIENTS;
  const windows = new Map<string, { count: number; resetAt: number }>();

  function evict(nowMs: number): void {
    for (const [key, entry] of windows) {
      if (entry.resetAt <= nowMs) windows.delete(key);
    }
    // Still full: drop the oldest insertion (Map keeps insertion order).
    if (windows.size >= maxKeys) {
      const oldest = windows.keys().next().value;
      if (oldest !== undefined) windows.delete(oldest);
    }
  }

  return {
    allow(key: string, nowMs: number = Date.now()): boolean {
      const open = windows.get(key);
      if (!open || open.resetAt <= nowMs) {
        if (windows.size >= maxKeys) evict(nowMs);
        windows.set(key, { count: 1, resetAt: nowMs + windowMs });
        return true;
      }
      if (open.count >= max) return false;
      open.count += 1;
      return true;
    },
    tracked(): number {
      return windows.size;
    },
  };
}

/** Path only: query/fragment stripped so no bearer token can reach the logs. */
function pathFromUri(value: unknown, requireHost?: string): string | null {
  if (typeof value !== 'string' || !value) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (requireHost && parsed.host !== requireHost) return null;
  const path = parsed.pathname || '/';
  return redactSensitivePath(path.slice(0, MAX_URI_LENGTH));
}

/** Same token shapes the API redacts in its own access logs. */
function redactSensitivePath(path: string): string {
  return path
    .replace(/\/orders\/track\/[^/?#]+/gi, '/orders/track/[REDACTED]')
    .replace(/\/bot\d{5,}:[A-Za-z0-9_-]+/gi, '/bot[REDACTED]');
}

/**
 * What was blocked: for a remote URL keep origin + path (the origin is the whole
 * point of the report), for CSP keywords (`inline`, `eval`, `data:`) keep the
 * keyword. Query strings are always dropped.
 */
function describeBlocked(value: unknown): string {
  if (typeof value !== 'string' || !value) return 'unknown';
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return value.slice(0, MAX_URI_LENGTH);
  }
  return redactSensitivePath(`${parsed.host}${parsed.pathname}`.slice(0, MAX_URI_LENGTH));
}

/** Directive *name* only — the report's full directive text repeats the policy. */
function directiveName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const match = value.trim().match(/^[a-z-]{1,63}/i);
  return match ? match[0] : '';
}

function pick(record: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (record[key] !== undefined) return record[key];
  }
  return undefined;
}

export function summarizeCspReports(text: string, host: string): CspReportSummary[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }

  const items = Array.isArray(parsed) ? parsed : [parsed];
  const summaries: CspReportSummary[] = [];

  for (const item of items.slice(0, MAX_REPORTS)) {
    if (!item || typeof item !== 'object') continue;
    const wrapped = (item as Record<string, unknown>)['csp-report'] ?? item;
    if (!wrapped || typeof wrapped !== 'object') continue;
    const report = wrapped as Record<string, unknown>;

    const document = pathFromUri(pick(report, 'document-uri', 'documentURI'), host);
    if (!document) continue;

    const directive =
      directiveName(pick(report, 'effective-directive', 'effectiveDirective')) ||
      directiveName(pick(report, 'violated-directive', 'violatedDirective'));

    const blocked = describeBlocked(pick(report, 'blocked-uri', 'blockedURI'));

    const rawStatus = pick(report, 'status-code', 'statusCode');
    const status =
      typeof rawStatus === 'number' && Number.isFinite(rawStatus) ? rawStatus : undefined;

    summaries.push({
      document,
      directive: directive || 'unknown',
      blocked,
      ...(status === undefined ? {} : { status }),
    });
  }

  return summaries;
}
