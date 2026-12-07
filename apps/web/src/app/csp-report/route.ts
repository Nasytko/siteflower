import { createRateLimiter, summarizeCspReports } from '@/lib/csp-report';

/**
 * CSP violation sink for the staged report-only policy (security-headers.ts).
 *
 * Mounted at `/csp-report` rather than `/api/csp-report` because nginx routes
 * every `/api/*` request to the Nest container, which has no such handler.
 *
 * Browsers post reports unauthenticated, so the input is treated as hostile: the
 * body is read as a byte-capped stream, nothing is echoed, per-client volume is
 * rate limited, and an accepted POST writes exactly one structured log line.
 */

const MAX_BODY_BYTES = 16_384;
const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const limiter = createRateLimiter();

/** Uniform answer: 204 with no body, whether the report was kept or dropped. */
function accepted(): Response {
  return new Response(null, { status: 204, headers: NO_STORE });
}

/**
 * Client identity for the rate limit. Nginx sets `X-Real-IP` to the peer address
 * (not forgeable through it) and appends that address last in
 * `X-Forwarded-For`, so the *head* of the chain is client-supplied and unusable.
 */
function clientKey(request: Request): string {
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const parts = forwarded
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    const tail = parts[parts.length - 1];
    if (tail) return tail;
  }
  return 'unknown';
}

/** Host used for the same-origin filter on `document-uri`. */
function requestHost(request: Request): string {
  const header = request.headers.get('host')?.trim();
  if (header) return header;
  try {
    return new URL(request.url).host;
  } catch {
    return '';
  }
}

/**
 * Counts bytes rather than UTF-16 units and stops at the cap, so a chunked body
 * (no `Content-Length` to trust) cannot be buffered past `maxBytes`.
 * Returns null when the cap is exceeded.
 */
async function readCappedBody(request: Request, maxBytes: number): Promise<string | null> {
  const stream = request.body;
  if (!stream) {
    const text = await request.text().catch(() => '');
    return new TextEncoder().encode(text).length > maxBytes ? null : text;
  }

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

export async function POST(request: Request): Promise<Response> {
  if (!limiter.allow(clientKey(request))) {
    return accepted();
  }

  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return accepted();
  }

  const text = await readCappedBody(request, MAX_BODY_BYTES);
  if (!text || process.env.CSP_REPORTS_LOG === 'false') {
    return accepted();
  }

  const reports = summarizeCspReports(text, requestHost(request));
  if (reports.length > 0) {
    // Single line per POST: the json-file log driver ships one entry per line.
    console.info(JSON.stringify({ event: 'csp_report', reports }));
  }

  return accepted();
}
