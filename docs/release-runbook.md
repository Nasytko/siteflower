# SiteFlower release runbook (shopbuket1)

Pull-based model: develop locally → push GitHub → server `git pull` → **one-command deploy**.

Cursor has **no SSH** to production. Never upload DB dumps to GitHub/CI. Never enable production auto-deploy on every push.

**Canonical entrypoint:**

```bash
./deploy.sh production
# or pinned:
./deploy.sh production <full-40-char-sha>
# plan only:
./deploy.sh production --dry-run
./deploy.sh production --dry-run <full-40-char-sha>
# deep cleanup (approved plan only — never ad-hoc DROP):
./deploy.sh production --cleanup-plan deploy/cleanup-plans/task05-seo-landing-drop.v1.json <sha>
```

This wraps `./scripts/release.sh production` (preflight → deploy). Lower-level commands remain available.

---

## Paths (server)

| Path | Purpose |
|------|---------|
| `/opt/shopbuket1` · `/opt/shopbuket1/repo` · `/opt/shopbuket1/current` | Git checkout (use whichever exists; ops scripts live in that tree) |
| `/etc/shopbuket1/production.env` | Secrets (not in Git) |
| `/var/backups/shopbuket1` | `pg_dump -Fc` backups (outside releases) |
| `/var/lib/shopbuket1` | Deploy lock + release metadata |
| `/var/lib/shopbuket1/releases/` | Release JSON (pruned; current/previous protected) |
| `/var/lib/shopbuket1/preflight/` | Preflight PASS/FAIL JSON reports (pruned; `latest` + release revisions protected) |

Compose project: **`shopbuket1`**. Never touch **`erpbuket1`**.

Production DB hostname inside Docker: **`postgres:5432`**.

Resolve checkout once:

```bash
cd /opt/shopbuket1/repo 2>/dev/null || cd /opt/shopbuket1/current 2>/dev/null || cd /opt/shopbuket1
pwd
ls deploy.sh
```

---

## 1. Publish the commit (developer workstation)

```bash
# after CI is green — the SHA must be on the remote before VPS can deploy it
git push origin HEAD
```

Do **not** deploy unpublished local commits. Pin an explicit SHA after it is published.

---

## 2. Fetch on the server (operator)

```bash
cd /opt/shopbuket1/repo 2>/dev/null || cd /opt/shopbuket1/current 2>/dev/null || cd /opt/shopbuket1
export SHOPBUKET1_ENV_FILE=/etc/shopbuket1/production.env
git fetch --tags --prune origin
# tip of a published feature branch:
git checkout feature/task-01-composition-simplify
git pull --ff-only origin feature/task-01-composition-simplify
# or pin: git checkout --detach <full-sha>
# or main: git checkout main && git pull --ff-only origin main
```

---

## 3. Dry-run (optional, safe)

Current VPS stack (no isolated rehearsal DB):

```bash
./deploy.sh staging --dry-run
./deploy.sh staging --dry-run <full-sha>
```

Future production path (rehearsal DB):

```bash
./deploy.sh production --dry-run
./deploy.sh production --dry-run <full-sha>
```

Prints current HEAD, target SHA, live release pointer, and planned stages. **No** backup, migrate, build, or container switch.

---

## 4. One-command deploy

**VPS / current live stack (use this):**

```bash
./deploy.sh staging
# or: ./deploy.sh staging <full-sha>
```

**Future production path (rehearsal then switch):**

```bash
./deploy.sh production
# or: ./deploy.sh production <full-sha>
```

Non-interactive. Stages:

1. `flock` deploy lock (blocks concurrent deploys)
2. Validate `/etc/shopbuket1/production.env` + Nginx/domain preflight
3. Resolve git to the target **commit SHA**
4. Migration conflict check + read-only table inventory (incl. `erp_sku_registry`)
5. Validated `pg_dump -Fc` → `/var/backups/shopbuket1/` (size + `pg_restore -l` TOC)
6. Restore + `prisma migrate deploy` on isolated `shopbuket1_preflight_<sha12>` only
7. Verify rehearsal (FK smoke + `erp_sku_registry` PK); drop temp DB
8. On PASS: build images, second `pre-migrate` backup, **live** `prisma migrate deploy`
9. Recreate api/web; startup + production healthchecks
10. Write release metadata; cleanup pass (§8) — image tags + dangling labelled images, orphan/one-off containers, release JSON, preflight reports, temp dumps; restores the git checkout to its branch (never backups, `.env`, volumes, media)

**Stop on FAIL** before live migrate. Production schema untouched until step 8.

**⚠️ This release drops tables (irreversible).** `20261208180000_drop_occasion_recipient_taxonomies` deletes the «Повод» / «К празднику» / «Кому» dictionaries — `occasions`, `recipients`, `product_occasions`, `product_recipients` — plus their `occasion` / `recipient` rows in `catalog_filter_definitions` / `catalog_category_filters`, and strips `occasionIds` / `recipientSlugs` style keys from catalog page `rules`. There is no down-migration: recovery is only a restore per §7 from the step 5 / step 8 dump under `/var/backups/shopbuket1/`. By design the old storefront URLs `/povod*`, `/k-prazdniku*`, `/komu*` return **404** (their `slug_redirects` rows are deleted, so no 301 exists). Filled dictionary content is lost — confirm the dump is non-empty before step 8.

Equivalent split form:

```bash
./scripts/release.sh preflight <full-sha>
./scripts/release.sh deploy <same-full-sha>
```

---

## 5. After deploy

```bash
./scripts/release.sh status
./scripts/release.sh releases
./scripts/release.sh seo-smoke
./scripts/release.sh seo-reconcile   # read-only; never DROP seo_landing_pages
./healthcheck.sh --production
```

Security smoke (see `docs/security-audit.md` § 18 for the full list):

```bash
curl -sI https://<domain>/ | grep -iE 'content-security-policy|permissions-policy'
curl -s https://<domain>/api/v1/storefront/settings -o nul -w "%{http_code}\n"   # 200, not 400
docker exec shopbuket1-web env | grep -cE 'POSTGRES_PASSWORD|S3_SECRET|BOT_TOKEN|HMAC_SECRET'   # 0
docker logs shopbuket1-api --since 10m | grep -E 'TRUST_PROXY|ALLOW_INSECURE_ADMIN_COOKIE'      # must be empty
```

In the browser: Devtools → Application → Cookies → `bouquet_admin_session` → `Secure` ✔ `HttpOnly` ✔.

---

## 6. Application rollback (manual)

```bash
./deploy.sh --help   # see also:
./scripts/release.sh rollback
# or: ./rollback.sh /var/lib/shopbuket1/releases/<file>.json
```

Restores **previous API/web images** only. **Does not** reverse Prisma migrations.

If a newer migration already ran and the previous app is schema-incompatible:

1. Do **not** auto `pg_restore` over production.
2. Prefer a forward fix + redeploy.
3. DB restore requires **explicit operator approval** (see §7).

Failed deploy **before** container switch leaves the running app untouched (migrate failure included).

Failed deploy **after** container switch: automatic app-image rollback is **refused** if this deploy already applied live migrations (`SCHEMA_ADVANCED=1`), to avoid running an old app against a newer schema. DB is never auto-rolled back.

---

## 7. Backup restore procedure (test first)

**Never** restore over the live `POSTGRES_DB` without a written recovery window.

**Backup TOC check ≠ restore proof.** `backup.sh` only runs size + `pg_restore -l` (structural). Full proof:

```bash
./scripts/release.sh restore-test \
  --dump /var/backups/shopbuket1/shopbuket1-....dump \
  --db shopbuket1_preflight_restore_manual1
```

Both `--dump` and `--db` are **required** (no automatic dump/DB selection). Target must match `shopbuket1_preflight_*` and must not be the live `POSTGRES_DB`. Performs full `pg_restore`, counts public tables, then **drops** the temp DB.

Manual recovery to a **new** DB (operator-approved):

1. Pick dump under `/var/backups/shopbuket1/` (newest successful preflight/pre-migrate).
2. Create a new database (not erpbuket1).
3. `pg_restore -U … -d <new_db> --no-owner --no-acl --exit-on-error < dump`
4. Point a staging stack at `<new_db>` and verify.
5. Only then consider cutover with downtime + approvals.

Backup rotation: aged dumps beyond `BACKUP_RETENTION_DAYS` (default 14) are removed, but the **newest** dump is never deleted.

---

## 8. Cleanup policy (a deploy must not leave garbage behind)

Every successful deploy ends with `post_deploy_cleanup`. The same pass can be run without
deploying anything:

```bash
./deploy.sh cleanup                 # retention sweep now
./deploy.sh cleanup --dry-run       # print what would be removed, remove nothing
./deploy.sh cleanup --prune-cache   # additionally trim the BuildKit build cache
```

What is cleaned, and what is protected from cleaning:

| Leftover | Rule | Never removed |
|----------|------|---------------|
| `shopbuket1-api` / `shopbuket1-web` tags | newest `SHOPBUKET1_IMAGE_TAGS_KEEP` (5) per repo | refs named by current/previous release JSON (rollback needs them) |
| Dangling (untagged) build leftovers, mostly `:local` re-tags | removed only when labelled `com.siteflower.stack=shopbuket1` | any image without that label — including `erpbuket1*` |
| Orphan compose containers (retired service, disabled worker) | `up -d --force-recreate --remove-orphans` at switch | containers of another compose project |
| Exited one-off `compose run` containers | older than 1h and labelled project `shopbuket1` | running/restarting containers |
| Release metadata JSON | newest `SHOPBUKET1_RELEASE_METADATA_KEEP` (10) | `current-release` / `previous-release` targets |
| Preflight reports | newest `SHOPBUKET1_PREFLIGHT_REPORTS_KEEP` (20) | `preflight/latest` + revisions of current/previous releases |
| `.json.superseded.<stamp>` markers | newest `SHOPBUKET1_PREFLIGHT_MARKERS_KEEP` (3) per report; orphans always removed | — |
| Interrupted writes: `*.json.tmp`, `.tmp-*.dump` | older than 60 min / `SHOPBUKET1_TMP_DUMP_MAX_AGE_MINUTES` (180) | anything still in flight |
| DB backups | `BACKUP_RETENTION_DAYS` (14) | the newest dump |
| Container logs | capped by compose itself: `json-file` 20m × 5 (api/web), 10m × 5 (worker) | — |
| Git checkout | restored to its original branch after a ref-pinned deploy | a dirty worktree is never moved |

**Never** auto-deleted: volumes (no `docker volume prune`), media/uploads, `.env`, backups
inside retention, PostgreSQL data, anything named `erpbuket1*`, and no
`docker system prune --volumes` under any circumstances.

Two things are **reported, not removed**, because silently doing them would cross a line:

- **BuildKit build cache** — it is shared host-wide, so trimming it also slows the next
  `erpbuket1` build. Its size is logged at every cleanup; removal needs `--prune-cache`
  (bounded by `SHOPBUKET1_BUILD_CACHE_KEEP_BYTES`, default 2 GiB).
- **Orphan rehearsal databases** (`shopbuket1_preflight_*`, only possible after SIGKILL in
  the middle of preflight) — listed by `./deploy.sh cleanup`; dropping one stays a
  deliberate operator command (§7 above).

Retention defaults live in `deploy/lib/common.sh`; every helper deletes through
`retention_rm`, so `--dry-run` cannot remove anything by accident.
Regression tests: `bash deploy/test/deploy-cleanup.test.sh`.

---

## 9. Local unit tests (developer / CI)

```bash
bash deploy/test/release-preflight.test.sh
bash deploy/test/deploy-health.test.sh
bash deploy/test/deploy-safe.test.sh         # dry-run stays read-only (state fingerprint)
bash deploy/test/migrate-image.test.sh       # rollback safety + forbids prune/reset/db push/hard-reset
bash deploy/test/cleanup-plan.test.sh
bash deploy/test/deploy-cleanup.test.sh      # §8 retention, image/container leftovers, worktree restore
bash deploy/test/nginx-provision.test.sh
bash deploy/test/resolve-ref.test.sh
bash deploy/test/prod-env-gate.test.sh       # fail-closed production env validation
bash deploy/test/admin-create-args.test.sh
bash deploy/test/api-prod-cli.test.sh        # needs a local Docker daemon — fails without one
```

One-liner for the whole directory (all but `api-prod-cli` are Docker-free):

```bash
for t in deploy/test/*.test.sh; do bash "$t" >/dev/null 2>&1 && echo "OK   $t" || echo "FAIL $t"; done
```

Workspace checks (use the pinned package manager — pnpm 9 in a shell PATH silently ignores
`pnpm-workspace.yaml` `overrides` and rewrites nothing):

```bash
npx --yes pnpm@10.17.0 install --frozen-lockfile
pnpm --filter @bouquet-one/api typecheck && pnpm --filter @bouquet-one/web typecheck
pnpm --filter @bouquet-one/api test          # unit; integration needs an isolated TEST_DATABASE_URL
npx --yes pnpm@10.17.0 audit --prod         # current baseline: 4 findings, see security-audit.md § 8
```

Integration specs are **never** pointed at the production database; they fail closed without
`TEST_DATABASE_URL` (`test/safe-test-database.ts`).

### 9.1 Isolated integration + E2E run

The guard is fail-closed on four independent axes (`apps/api/test/safe-test-database.ts`): an explicit
`TEST_DATABASE_ALLOW_INTEGRATION=1` is required, the host must be `localhost`/`127.0.0.1`/`::1`, the
database name must match `*_(test|ci|audit|integration)` while `bouquet_one|postgres|template0|template1`
are refused outright, and `current_database()` is read back and compared before any pool is opened.
A production URL therefore cannot be reached by accident — it fails on host *and* on name.

`packages/database/prisma.config.ts` loads the repo-root `.env` with plain `dotenv`, which does **not**
override an existing `process.env`, so an exported URL wins. Proven here (no live DB needed): from
`packages/database`, `npx prisma migrate status` with a bogus exported URL reports *that* URL:

```
Datasource "db": PostgreSQL database "bouquet_probe_nonexistent", schema "public" at "127.0.0.1:59999"
Error: P1001: Can't reach database server at `127.0.0.1:59999`
```

Run the same check against the real isolated URL before migrating — Prisma prints the resolved host and
database name, never the credentials:

```bash
cd packages/database && DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate status; cd ../..
# expected: Datasource "db": PostgreSQL database "bouquet_audit_test", … at "localhost:5433"
```

```powershell
cd packages/database; $env:DATABASE_URL = $env:TEST_DATABASE_URL; npx prisma migrate status; cd ../..
# expected: Datasource "db": PostgreSQL database "bouquet_audit_test", … at "localhost:5433"
```

If that line names any other database, stop — the export did not take. (`pnpm --filter
@bouquet-one/database exec prisma …` resolves the URL the same way but cannot find the `prisma`
binary, so use the `cd` form above.)

Linux / Git Bash:

```bash
docker compose -f deploy/docker-compose.yml up -d postgres
docker compose -f deploy/docker-compose.yml exec -T postgres \
  psql -U bouquet -d postgres -c 'CREATE DATABASE bouquet_audit_test;'

export TEST_DATABASE_URL='postgresql://bouquet:bouquet_dev_password@localhost:5433/bouquet_audit_test'
export TEST_DATABASE_ALLOW_INTEGRATION=1
DATABASE_URL="$TEST_DATABASE_URL" pnpm db:migrate:deploy   # schema onto the isolated DB only

pnpm --filter @bouquet-one/api test:unit
pnpm --filter @bouquet-one/api test:integration
pnpm --filter @bouquet-one/web test
pnpm --filter @bouquet-one/contracts test
```

Windows PowerShell (same steps, no bash syntax mixed in):

```powershell
docker compose -f deploy/docker-compose.yml up -d postgres
docker compose -f deploy/docker-compose.yml exec -T postgres `
  psql -U bouquet -d postgres -c 'CREATE DATABASE bouquet_audit_test;'

$env:TEST_DATABASE_URL = 'postgresql://bouquet:bouquet_dev_password@localhost:5433/bouquet_audit_test'
$env:TEST_DATABASE_ALLOW_INTEGRATION = '1'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
pnpm db:migrate:deploy

pnpm --filter @bouquet-one/api test:unit
pnpm --filter @bouquet-one/api test:integration
pnpm --filter @bouquet-one/web test
pnpm --filter @bouquet-one/contracts test
```

`pnpm --filter @bouquet-one/api test` runs unit **and** integration in one go, so without both variables
it exits non-zero by design — call `test:unit` when there is no isolated database.

E2E (Playwright starts api + web itself with `NODE_ENV=production`, `TRUST_PROXY=false`,
loopback `CORS_ORIGINS` and `ALLOW_INSECURE_ADMIN_COOKIE=true` — the only place that flag is legitimate).
Because that stack **writes** (orders, sessions, audit rows), `playwright.config.ts` refuses to start when
an exported `DATABASE_URL` names a non-loopback host or a non-disposable database
(`bouquet_one|postgres|template0|template1`) — hence the explicit export below. Unset `DATABASE_URL`
still falls back to `.env`, so always export it for E2E:

```bash
npx playwright install chromium        # or PLAYWRIGHT_USE_SYSTEM_CHROME=true
pnpm build                             # web must be a built standalone bundle
export DATABASE_URL='postgresql://bouquet:bouquet_dev_password@localhost:5433/bouquet_one_dev'
export ALLOW_DEV_CATALOG_SEED=true
pnpm seed:dev-catalog                  # e2e/global-setup.ts requires /products/ameli AVAILABLE
pnpm test:e2e
RUN_VISUAL_QA=true pnpm test:e2e:visual   # screenshot matrix — run after storefront changes
```

```powershell
npx playwright install chromium
pnpm build
$env:DATABASE_URL = 'postgresql://bouquet:bouquet_dev_password@localhost:5433/bouquet_one_dev'
$env:ALLOW_DEV_CATALOG_SEED = 'true'
pnpm seed:dev-catalog
pnpm test:e2e
$env:RUN_VISUAL_QA = 'true'; pnpm test:e2e:visual
```

Seed E2E into a throwaway database of its own: `global-setup.ts` fails loudly when the commerce fixture
is missing, and catalog seeds are not idempotent with integration-suite truncation.

Full server preflight cannot be claimed from Cursor (no production access).

---

## 10. Security incident notes

| Situation | Action |
|-----------|--------|
| Suspected admin cookie theft | Reset the password through Admin → Users (or `deploy/ops/admin-reset-password-existing.cjs`): both revoke **all** live sessions transactionally and write `ADMIN_PASSWORD_RESET`. Then review `/api/v1/admin/audit` for that `sessionId` |
| Suspected Telegram token exposure | Revoke the bot in @BotFather, issue a new `TELEGRAM_BOT_TOKEN`, restart api/worker. Notification chats contain customer names and addresses |
| ERP secret exposure | Rotate `INTEGRATION_HMAC_SECRET` + `INTEGRATION_KEY_ID` on both sides; nonces are single-use, so old signatures stop replaying immediately |
| CSP violations flooding the web log | The sink already caps body size (16 KiB streamed), report fields (5 per POST) and per-client volume (`CSP_REPORT_WINDOW_MAX`/min), and writes one JSON line per accepted POST. To stop logging entirely: `CSP_REPORTS_LOG=false` on the web service and restart — the sink still answers `204` and never echoes the report |
| Need a quick local prod boot over http | `ALLOW_INSECURE_ADMIN_COOKIE=true` belongs to the Playwright harness only (`playwright.config.ts`, loopback `CORS_ORIGINS`). A production deploy aborts on it (`deploy/lib/common.sh`) and the API ignores it behind a non-loopback origin, logging that it was overridden |
| Media upload rejected with `MEDIA_UNSUPPORTED` | Check the file really is JPEG/PNG/WebP/AVIF — `hasImageSignature()` rejects other containers before the parser runs (`docs/security-audit.md` § 8) |

---

## Approvals required

| Action | Approval |
|--------|----------|
| Push / publish commit (incl. Task 04A) | review / CI green |
| Server `./deploy.sh production` (live migrate) | explicit ops after dry-run + understanding of SHA |
| DB restore onto production | separate written approval + recovery window |
| DROP `seo_landing_pages` / legacy SEO tables | separate cutover report — **not** automated |
| Touch `erpbuket1` | never |
| Production auto-deploy on push | never |
