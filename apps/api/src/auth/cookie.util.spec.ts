import { adminCookieSecure, setSessionCookie } from './cookie.util';

type FakeAppConfig = {
  isProduction: boolean;
  allowInsecureAdminCookie: boolean;
  allowProductionLocalMedia: boolean;
};

function config(overrides: Partial<FakeAppConfig> = {}): FakeAppConfig {
  return {
    isProduction: true,
    allowInsecureAdminCookie: false,
    allowProductionLocalMedia: false,
    ...overrides,
  } as FakeAppConfig;
}

describe('adminCookieSecure', () => {
  it('requires Secure in production', () => {
    expect(adminCookieSecure(config() as never)).toBe(true);
  });

  it('keeps Secure even when local media is enabled in production', () => {
    expect(
      adminCookieSecure(config({ allowProductionLocalMedia: true }) as never),
    ).toBe(true);
  });

  it('drops Secure only through the explicit opt-in', () => {
    expect(
      adminCookieSecure(config({ allowInsecureAdminCookie: true }) as never),
    ).toBe(false);
  });

  it('stays off outside production so local http boots work', () => {
    expect(adminCookieSecure(config({ isProduction: false }) as never)).toBe(false);
  });
});

describe('setSessionCookie', () => {
  it('writes an HttpOnly SameSite=Lax cookie with the computed Secure flag', () => {
    let writes = 0;
    let writtenName = '';
    let writtenValue = '';
    let writtenOptions: Record<string, unknown> = {};
    const res = {
      cookie: (name: string, value: string, options: Record<string, unknown>) => {
        writes += 1;
        writtenName = name;
        writtenValue = value;
        writtenOptions = options;
        return res;
      },
    } as never;
    const expiresAt = new Date(Date.now() + 60_000);

    setSessionCookie(res, 'raw-token', config({ allowProductionLocalMedia: true }) as never, expiresAt);

    expect(writes).toBe(1);
    expect(writtenName).toBe('bouquet_admin_session');
    expect(writtenValue).toBe('raw-token');
    expect(writtenOptions.httpOnly).toBe(true);
    expect(writtenOptions.sameSite).toBe('lax');
    expect(writtenOptions.path).toBe('/');
    expect(writtenOptions.secure).toBe(true);
    expect(writtenOptions.expires).toEqual(expiresAt);
  });
});
