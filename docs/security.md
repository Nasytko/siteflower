# Security

## Baseline

- Helmet, Zod env validation, ValidationPipe
- Structured errors without production stack traces
- Request IDs, Pino logging (redacts cookies/passwords)
- CORS allowlist + credentials for admin cookies
- Global rate limit; login route uses a stricter override (`LOGIN_THROTTLE_*`)
- Trust proxy for Nginx
- Graceful shutdown

## Admin authentication (Phase 1)

See [auth.md](auth.md), [permissions.md](permissions.md), [audit.md](audit.md).

| Concern | Implementation |
| --- | --- |
| Password hashing | Argon2id (m=19456, t=2, p=1) |
| Session | Opaque HttpOnly cookie + SHA-256 hash in PostgreSQL |
| Cookie transport | `Secure` is mandatory in production (`adminCookieSecure()`). `ALLOW_INSECURE_ADMIN_COOKIE=true` is the only override (local http boot / Playwright); in production the API ignores it unless every `CORS_ORIGINS` entry is loopback, and `deploy/lib/common.sh` refuses to deploy with it at all |
| Authorization | RBAC permissions, `@RequirePermissions` AND semantics |
| Audit | Append-only, transactional with sensitive mutations |
| CSRF | SameSite=Lax + Origin/Referer allowlist check |
| Bootstrap | `pnpm admin:create` only — no default password |

## Response headers (Next.js)

`apps/web/src/lib/security-headers.ts` is the single source, mounted on `/:path*` in `next.config.ts`
so static routes and 404s are covered too. CSP is **staged**, because Next 16 ships the RSC payload
as inline `<script>` elements and config-level `headers()` cannot mint nonces:

| Header | Content | Effect |
| --- | --- | --- |
| `Content-Security-Policy` | `object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` | enforced now; no script/style directives, so nothing can break |
| `Content-Security-Policy-Report-Only` | full fetch policy; `img-src` derived from `images.remotePatterns`, `frame-src` keeps the Yandex Maps widget | collects evidence for the enforce flip; **blocks nothing** |
| `Permissions-Policy` | `camera=(), microphone=(), usb=(), midi=(), payment=(), display-capture=(), interest-cohort=()` | `geolocation` intentionally left at its default (Yandex Maps) |

Reports land on `POST /csp-report` (`apps/web/src/app/csp-report/route.ts`): unauthenticated by design.
The path is deliberately **not** under `/api/` — nginx sends every `/api/*` request to the Nest container,
which has no such handler, so reports would 404 and the staged policy would collect nothing. Limits:
the body is streamed and cut off at 16 KiB (counted in bytes, so a chunked request with a lying
`Content-Length` cannot make the container buffer it), each client gets a fixed-window budget of
`CSP_REPORT_WINDOW_MAX` POSTs per minute, an accepted POST writes exactly one JSON log line, and the answer
is always `204 no-store` — kept or dropped, never an echo. `summarizeCspReports()` keeps only
`{document, directive, blocked}` — query/fragment stripped, same-host `document-uri` only, tracking and
bot-token paths redacted, `script-sample` / `referrer` / `original-policy` never logged.
Set `CSP_REPORTS_LOG=false` to stop writing them.

Enforce flip checklist and current gaps: [security-audit.md](security-audit.md) § 2.3 and § 16.

## Container privilege split

`deploy/docker-compose.prod.yml` gives `web` **no** `env_file`: only `NODE_ENV`, `API_URL`, `PORT`,
`HOSTNAME`, `NEXT_PUBLIC_SITE_URL`, `ALLOW_INDEXING`, `REVALIDATE_SECRET`, `CSP_REPORTS_LOG`.
Media origins reach the image as build args (they are baked into `next build`), so a compromised
storefront container holds nothing that can forge an admin session, read the database or touch S3/ERP/Telegram.
`api` and `worker` keep the full env file. Verify after deploy with
`docker exec shopbuket1-web env | grep -cE 'POSTGRES_PASSWORD|S3_SECRET|BOT_TOKEN|HMAC_SECRET'` → `0`.

## CSRF threat model

Admin UI and API are same-site in production (web origin; API via reverse proxy/rewrite).
`SameSite=Lax` blocks cross-site POSTs carrying the session cookie.
`AdminCsrfGuard` additionally requires `Origin` or `Referer` to match `CORS_ORIGINS` for mutating `/admin` routes in production.

## Limitations

- No email-based password reset yet (admin-set reset only)
- No step-up MFA yet — ROI analysis in [security-audit.md](security-audit.md) § 9 (step-up first, TOTP second)
- Custom roles UI not implemented (system roles only)
- Enforced `script-src` is not in place until Next.js nonces replace `'unsafe-inline'`; until then the
  fetch policy is Report-Only and the enforced header covers `object-src` / `base-uri` / `form-action` / `frame-ancestors` only
- Admin sessions are deliberately **not** bound to User-Agent/IP (UA is not a device identifier and the
  binding would not stop same-browser session riding) — accepted residual risk, see § 4.1 of the audit

Customer checkout remains registration-free (commerce invariant).

## Commerce (Phase 4)

| Concern | Implementation |
| --- | --- |
| Price tampering | Server ignores client prices; validates cart from DB |
| Tracking | Cryptographic token; SHA-256 stored; never `/order/:id` alone |
| Idempotency | Unique key + payload hash; concurrent create → one Order |
| IDOR (admin) | `ORDERS_READ` / `ORDERS_UPDATE` on admin order routes |
| CSRF | Same admin Origin/Referer guard on mutations |
| PII logging | Pino redacts purchaser/recipient phones, names, address, card, comment, tracking `token` param |
| XSS | Card/comment rendered as text; length-limited |
| Rate limit | Order create throttled (`POST /orders`, 60/min) |

See [checkout.md](checkout.md), [orders.md](orders.md).
