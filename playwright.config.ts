import { defineConfig, devices } from '@playwright/test';

const webUrl = process.env.PLAYWRIGHT_WEB_URL ?? 'http://127.0.0.1:3000';
const apiUrl = process.env.PLAYWRIGHT_API_URL ?? 'http://127.0.0.1:3001';

/** Prefer system Chrome when Playwright CDN Chromium install is blocked. */
const useSystemChrome = process.env.PLAYWRIGHT_USE_SYSTEM_CHROME === 'true';

/** Stable non-production secrets so `NODE_ENV=production` API boot is valid for local E2E. */
const e2eSessionHmac =
  process.env.SESSION_HMAC_SECRET &&
  process.env.SESSION_HMAC_SECRET.length >= 32 &&
  !process.env.SESSION_HMAC_SECRET.includes('dev-only') &&
  !process.env.SESSION_HMAC_SECRET.includes('change-me')
    ? process.env.SESSION_HMAC_SECRET
    : 'e2e-only-session-hmac-secret-32chars-min';
const e2eRecoveryKey =
  process.env.ORDER_RECOVERY_ENCRYPTION_KEY ??
  Buffer.from('e2e-recovery-key-32-bytes-exact!').toString('base64');

/**
 * E2E boots the API with `NODE_ENV=production`, so an ambient production `DATABASE_URL` would be
 * *written to* (orders, sessions, audit rows), not just read. Loopback host only, and never a
 * non-disposable database name — that also covers a production dump restored locally. The isolated
 * run in docs/release-runbook.md § 9.1 exports the URL explicitly; leaving it unset keeps `.env`.
 */
const E2E_LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const E2E_FORBIDDEN_DATABASES = new Set(['bouquet_one', 'postgres', 'template0', 'template1']);

function assertE2eDatabaseIsLocal(): void {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) return;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('playwright: DATABASE_URL is not a valid URL — refusing to start the stack.');
  }
  const host = url.hostname.toLowerCase();
  if (!E2E_LOCAL_HOSTS.has(host)) {
    throw new Error(
      `playwright: refusing E2E against non-local database host "${host}". ` +
        'Use a throwaway loopback database (docs/release-runbook.md § 9.1).',
    );
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, '').split('/')[0] ?? '');
  if (E2E_FORBIDDEN_DATABASES.has(database)) {
    throw new Error(
      `playwright: refusing E2E against database "${database}" — it is not disposable.`,
    );
  }
}

assertE2eDatabaseIsLocal();

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  // Visual screenshot matrix is opt-in (RUN_VISUAL_QA=true or explicit path to the file).
  testIgnore:
    process.env.RUN_VISUAL_QA === 'true' ||
    process.argv.some((arg) => arg.replace(/\\/g, '/').includes('visual-qa'))
      ? []
      : ['**/visual-qa.spec.ts'],
  fullyParallel: false,
  workers: process.env.CI ? 2 : 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    trace: process.env.CI ? 'on-first-retry' : 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(useSystemChrome ? { channel: 'chrome' as const } : {}),
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // Mobile project is for commerce viewport coverage only — avoid re-running smoke/storefront.
      name: 'mobile-chrome',
      testMatch: /commerce\.spec\.ts/,
      use: {
        ...devices['Pixel 5'],
        ...(useSystemChrome ? { channel: 'chrome' as const } : {}),
      },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @bouquet-one/api start',
      url: `${apiUrl}/api/v1/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        API_PORT: '3001',
        CORS_ORIGINS: `${webUrl},http://localhost:3000`,
        SWAGGER_ENABLED: 'false',
        TRUST_PROXY: 'false',
        LOG_LEVEL: 'error',
        SESSION_HMAC_SECRET: e2eSessionHmac,
        ORDER_RECOVERY_ENCRYPTION_KEY: e2eRecoveryKey,
        // Local E2E uses filesystem media; production still requires S3 unless explicitly opted in.
        ALLOW_PRODUCTION_LOCAL_MEDIA: 'true',
        // E2E is served over http://127.0.0.1 while NODE_ENV=production, so the
        // admin cookie needs an explicit opt-out of Secure here only.
        ALLOW_INSECURE_ADMIN_COOKIE: 'true',
        MEDIA_STORAGE: process.env.MEDIA_STORAGE ?? 'local',
        MEDIA_LOCAL_ROOT: process.env.MEDIA_LOCAL_ROOT ?? './storage/media',
        MEDIA_PUBLIC_BASE_URL:
          process.env.MEDIA_PUBLIC_BASE_URL ?? `${apiUrl}/api/v1/media`,
      },
    },
    {
      // Matches deploy/Dockerfile.web: node apps/web/server.js from .next/standalone.
      command: 'pnpm --filter @bouquet-one/web start',
      url: webUrl,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: '3000',
        HOSTNAME: '127.0.0.1',
        NEXT_PUBLIC_SITE_URL: webUrl,
        ALLOW_INDEXING: process.env.ALLOW_INDEXING ?? 'false',
        API_URL: apiUrl,
        // Local seed media uses 127.0.0.1/localhost; Next/Image blocks private IPs in production unless opted in.
        ALLOW_LOCAL_IMAGE_IP: 'true',
        REVALIDATE_SECRET:
          process.env.REVALIDATE_SECRET && process.env.REVALIDATE_SECRET.length >= 16
            ? process.env.REVALIDATE_SECRET
            : 'e2e-only-revalidate-secret',
      },
    },
  ],
});
