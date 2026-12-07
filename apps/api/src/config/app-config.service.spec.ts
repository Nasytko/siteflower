import { AppConfigService } from './app-config.service';
import type { AppEnv } from './env.validation';

function service(env: Partial<AppEnv>): AppConfigService {
  const config = { get: (key: keyof AppEnv) => env[key] } as never;
  return new AppConfigService(config);
}

const LOOPBACK_ORIGINS = 'http://127.0.0.1:3000,http://localhost:3000';

describe('allowInsecureAdminCookie', () => {
  it('stays off without the explicit opt-in', () => {
    expect(
      service({
        NODE_ENV: 'production',
        CORS_ORIGINS: LOOPBACK_ORIGINS,
        ALLOW_INSECURE_ADMIN_COOKIE: false,
      }).allowInsecureAdminCookie,
    ).toBe(false);
  });

  it('is honored outside production', () => {
    expect(
      service({
        NODE_ENV: 'development',
        CORS_ORIGINS: 'https://shopbuket.by',
        ALLOW_INSECURE_ADMIN_COOKIE: true,
      }).allowInsecureAdminCookie,
    ).toBe(true);
  });

  it('is honored in production only for the loopback-only E2E harness', () => {
    expect(
      service({
        NODE_ENV: 'production',
        CORS_ORIGINS: LOOPBACK_ORIGINS,
        ALLOW_INSECURE_ADMIN_COOKIE: true,
      }).allowInsecureAdminCookie,
    ).toBe(true);
  });

  it('is ignored in production once a public origin is configured', () => {
    expect(
      service({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://shopbuket.by',
        ALLOW_INSECURE_ADMIN_COOKIE: true,
      }).allowInsecureAdminCookie,
    ).toBe(false);
  });

  it('is ignored when the origin list mixes loopback and public hosts', () => {
    expect(
      service({
        NODE_ENV: 'production',
        CORS_ORIGINS: `${LOOPBACK_ORIGINS},https://shopbuket.by`,
        ALLOW_INSECURE_ADMIN_COOKIE: true,
      }).allowInsecureAdminCookie,
    ).toBe(false);
  });

  it('is ignored when the origin list is empty (fail closed)', () => {
    expect(
      service({
        NODE_ENV: 'production',
        CORS_ORIGINS: '',
        ALLOW_INSECURE_ADMIN_COOKIE: true,
      }).allowInsecureAdminCookie,
    ).toBe(false);
  });

  it('keeps the raw request visible so boot can explain the override', () => {
    const appConfig = service({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://shopbuket.by',
      ALLOW_INSECURE_ADMIN_COOKIE: true,
    });
    expect(appConfig.requestsInsecureAdminCookie).toBe(true);
    expect(appConfig.allowInsecureAdminCookie).toBe(false);
  });
});
