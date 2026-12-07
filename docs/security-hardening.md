# Security hardening (Phase 4.2)

This document records production-facing security decisions after the Phase 4.2 remediation. It is not a product roadmap.

## Checkout idempotency recovery

- Scope: `orders.create`
- Table: `idempotency_records` (separate from transactional outbox)
- Request identity: SHA-256 of a **canonical business payload** (sorted items, normalized phones, fulfillment fields). Transport headers and JSON key order do not affect the hash.
- On first success the server stores AES-256-GCM ciphertext of `{ trackingToken, orderId, orderNumber }` only.
- Layout: `iv(12) || authTag(16) || ciphertext`
- Key: `ORDER_RECOVERY_ENCRYPTION_KEY` (base64 → exactly 32 bytes). `encryption_key_version` column supports future rotation (new writes N+1; old key temporarily for reads).
- TTL: `ORDER_RECOVERY_TTL_HOURS` (default 48). After expiry, replay returns the same order **without** a tracking token.
- Same key + different payload → `409 Conflict` (no token).
- Concurrent same key → one Order, one OrderEvent, one OutboxEvent, one IdempotencyRecord; all callers can recover the same token while TTL is valid.

## Tracking token

- 32 random bytes, base64url (43 chars) — bearer credential
- Only SHA-256 hex stored on `orders.tracking_token_hash`
- Format gate before lookup; malformed → generic 404
- API headers: `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow, noarchive`
- Storefront `/order/*`: same privacy headers; metadata canonical is `/order` (token never in OG/canonical)
- Access logs redact `/orders/track/[REDACTED]`
- Soft throttle: 120/min/IP (entropy already blocks brute-force)

## Media

- Magic-byte MIME via `file-type` (not extension trust)
- Allowed: JPEG, PNG, WebP, AVIF (no SVG upload/serve from local media)
- `limitInputPixels = 25_000_000`; edges above 6000px are downscaled before master encode; upload hard ceiling `MEDIA_MAX_BYTES` default 25MB (keep nginx `client_max_body_size` ≥ that)
- Metadata stripped (no `withMetadata()`)
- Local serve resolves paths under media root (`resolve` + relative prefix check)

## Admin auth boundaries

- CSRF / session guards match `/api/v1/admin` prefix only (not substring `admin`)
- Session cookie `Secure` is forced in production (`adminCookieSecure()`); the transport decision is
  independent of `ALLOW_PRODUCTION_LOCAL_MEDIA`. Only `ALLOW_INSECURE_ADMIN_COOKIE=true` relaxes it
  (development / Playwright on `http://127.0.0.1`), and `main.ts` logs an error on every such start
- Production startup also logs an error when `TRUST_PROXY` is off, because throttling and audit `ipHash`
  silently collapse onto the proxy address. With `trust proxy = 1` behind Nginx a client-supplied
  `X-Forwarded-For` is **not** trusted (proven in `apps/api/src/common/trust-proxy.spec.ts`). The flag is not
  merely advisory: `validate_production_env` (`deploy/lib/common.sh`) **aborts the deploy** unless it is true,
  and the same validator aborts when `ALLOW_INSECURE_ADMIN_COOKIE` is truthy (asserted by
  `deploy/test/prod-env-gate.test.sh`, Git Bash / Linux only)
- Defence in depth for that cookie flag: even if it reaches a running container, `AppConfigService.allowInsecureAdminCookie`
  returns false in production unless every `CORS_ORIGINS` entry is loopback, so a public origin keeps `Secure`
  on and `main.ts` logs that the flag was ignored

## CSP (staged) and report sink

- `apps/web/src/lib/security-headers.ts` builds one `/:path*` entry: enforced non-script directives
  (`object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`) plus a
  `Content-Security-Policy-Report-Only` fetch policy whose `img-src` is derived from `images.remotePatterns`
  and whose `frame-src` keeps the Yandex Maps embed alive
- Report-only **does not block**; it is evidence for the enforce flip (nonces for Next's inline RSC bootstrap)
- `POST /csp-report` (deliberately outside `/api/`, which Nginx routes to the API container): the body is
  streamed with a 16 KiB byte cap — enforced while reading, so a chunked request with a false
  `Content-Length` cannot be buffered past it; per-client fixed-window rate limit
  (`CSP_REPORT_WINDOW_MAX` POSTs / `CSP_REPORT_WINDOW_MS`); always `204 no-store`, never an echo; one JSON
  log line per accepted POST (`{"event":"csp_report","reports":[…]}`); same-host filter, path-only URIs with
  tracking and bot-token segments redacted, `script-sample`/`referrer`/`original-policy` dropped.
  `CSP_REPORTS_LOG=false` disables logging. Covered by `src/lib/csp-report-endpoint.test.ts`
- API keeps `contentSecurityPolicy: false` deliberately — it serves JSON and bytes, not HTML; `nosniff`
  plus the media MIME allowlist are the right controls there

## Container privilege split

- `web` has no `env_file`; its runtime env is an explicit eight-value allowlist (`NODE_ENV`, `API_URL`,
  `PORT`, `HOSTNAME`, `NEXT_PUBLIC_SITE_URL`, `ALLOW_INDEXING`, `REVALIDATE_SECRET`, `CSP_REPORTS_LOG`).
  Media origins are build args, baked by `next build`
- `api` and `worker` keep the full env file; Postgres keeps its own service env

## Dependency posture

- `pnpm audit --prod` is re-run on every lockfile change (was 32, now 4 findings; see
  [security-audit.md](security-audit.md) § 8 for what each remaining one is and why it stays)
- Transitive fixes go through `pnpm-workspace.yaml` `overrides`, never across a major boundary that a
  consumer was written against. Install with the pinned package manager
  (`npx pnpm@10.17.0 install`): pnpm 9 ignores workspace-yaml overrides and rewrites nothing
- `file-type` stays on 16.5.4 (v17+ is ESM-only, `apps/api` builds CJS). Uploads are gated by
  `hasImageSignature()` (JPEG / PNG / `RIFF…WEBP` / ISO-BMFF `ftyp`) **before** the parser runs, so the
  advisory's ASF path is unreachable; the authoritative MIME check and allowlist are unchanged
- `mysql2` / `deepmerge-ts` are exact pins owned by `prisma`; neither code path runs on a PostgreSQL-only stack

## Request ID

- Accept `[A-Za-z0-9_-]{8,128}` else generate UUID

## Revalidation

- API → web on-demand revalidation after catalog/storefront admin mutations
- Production URL: `http://web:3000/api/revalidate` on Docker network `shopbuket1_internal` (Compose default on api; no public HTTPS hop)
- Shared `REVALIDATE_SECRET` via env_file on both containers; unset ⇒ API fail-soft no-op
- Never `NEXT_PUBLIC_*`; secret not baked into web image build args
- `x-revalidate-secret` compared via SHA-256 + `timingSafeEqual`
- Bounded body / tags / paths; internal path pattern only; 5s API timeout; HTTP/network errors logged as warn only
- No `depends_on: web` on api (web already depends on healthy api — avoid circular wait)

## Swagger

- Development: always on
- Production / test: off unless `SWAGGER_ENABLED=true`

## Production env fail-fast

Required / validated when `NODE_ENV=production`:

- `DATABASE_URL`
- `SESSION_HMAC_SECRET` (≥32, non-placeholder)
- `ORDER_RECOVERY_ENCRYPTION_KEY` (32-byte base64)
- No wildcard CORS

## Client idempotency lifecycle

- Key stored in `sessionStorage` for one checkout intent (survives refresh)
- Cleared after confirmed successful order
- New checkout session → new key

## Deferred (not Phase 4.2)

- CSP **enforce** of the fetch policy (needs nonces for Next's inline RSC bootstrap); staged policy is live
- Session step-up re-auth for destructive admin actions (audit § 9)
- Outbox worker / ERP consumer
- CAPTCHA / bot anti-abuse beyond rate limits
- KMS / automated key rotation
- Site Health UI
- Redis caches

## Future outbox worker (schema ready)

Claim by `processed_at IS NULL` ordered by `created_at`; increment `attempts`; exponential backoff; idempotent consumer; dead-letter after N failures. Do not process inside order transactions.
