import { ADMIN_SESSION_COOKIE } from '@bouquet-one/contracts';
import type { Response } from 'express';
import type { AppConfigService } from '../config/app-config.service';

/**
 * `Secure` is mandatory in production. The only exception is the explicit
 * ALLOW_INSECURE_ADMIN_COOKIE opt-in (local http boots / Playwright harness),
 * which main.ts reports as an error on every start.
 */
export function adminCookieSecure(appConfig: AppConfigService): boolean {
  return appConfig.isProduction && !appConfig.allowInsecureAdminCookie;
}

export function setSessionCookie(
  res: Response,
  rawToken: string,
  appConfig: AppConfigService,
  absoluteExpiresAt: Date,
): void {
  res.cookie(ADMIN_SESSION_COOKIE, rawToken, {
    httpOnly: true,
    secure: adminCookieSecure(appConfig),
    sameSite: 'lax',
    path: '/',
    expires: absoluteExpiresAt,
  });
}

export function clearSessionCookie(res: Response, appConfig: AppConfigService): void {
  res.cookie(ADMIN_SESSION_COOKIE, '', {
    httpOnly: true,
    secure: adminCookieSecure(appConfig),
    sameSite: 'lax',
    path: '/',
    expires: new Date(0),
  });
}
