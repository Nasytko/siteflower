import { BadRequestException } from '@nestjs/common';

/** Same 500-char ceiling as contracts/validateCustomHref, which the web layer applies on render. */
const CONTACT_URL_MAX_LENGTH = 500;

/**
 * Allow only same-origin media paths (`/…`) or absolute http(s) URLs.
 * Rejects protocol-relative `//evil` and non-http schemes.
 */
export function requirePublicMediaUrl(value: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new BadRequestException(`${field} is required`);
  }
  if (trimmed.length > 1000) {
    throw new BadRequestException(`${field} is too long`);
  }
  try {
    if (trimmed.startsWith('/')) {
      if (trimmed.startsWith('//') || trimmed.includes('\\')) {
        throw new Error('bad path');
      }
      return trimmed;
    }
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('bad protocol');
    }
    return trimmed;
  } catch {
    throw new BadRequestException(`${field} must be a valid URL`);
  }
}

export function optionalPublicMediaUrl(
  value: string | null | undefined,
  field: string,
): string | null {
  if (value === undefined || value === null || value.trim() === '') return null;
  return requirePublicMediaUrl(value, field);
}

/**
 * Bare `host.tld[/path]` saved before the href validators landed. Requires a dot
 * and forbids a leading `/` and any colon, so `javascript:`/`data:` payloads and
 * protocol-relative `//host` can never match.
 */
const LEGACY_BARE_HOST =
  /^(?!\/\/)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:\/\S*)?$/i;

function normalizeLegacyHttpUrl(trimmed: string): string {
  return LEGACY_BARE_HOST.test(trimmed) ? `https://${trimmed}` : trimmed;
}

/**
 * Absolute http(s) URL only — for CMS-authored outbound contact links that are
 * rendered directly into `href`. Rejects site-relative paths, protocol-relative
 * `//host`, and every non-http scheme (`javascript:`, `data:`, `vbscript:`).
 */
export function requirePublicHttpUrl(value: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new BadRequestException(`${field} is required`);
  }
  if (trimmed.length > CONTACT_URL_MAX_LENGTH) {
    throw new BadRequestException(`${field} is too long`);
  }
  const candidate = normalizeLegacyHttpUrl(trimmed);
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('bad protocol');
    }
  } catch {
    throw new BadRequestException(`${field} must be a full http(s) URL`);
  }
  return candidate;
}

/**
 * Read-path counterpart for rows written before the validator existed: normalize
 * legacy bare hosts and drop anything still unsafe instead of throwing, so one
 * corrupt CMS value cannot take the storefront (or an unrelated admin save) down.
 */
export function coercePublicHttpUrl(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  if (!trimmed) {
    return null;
  }
  try {
    return requirePublicHttpUrl(trimmed, 'url');
  } catch {
    return null;
  }
}

export function optionalPublicHttpUrl(
  value: string | null | undefined,
  field: string,
): string | null {
  if (value === undefined || value === null || value.trim() === '') return null;
  return requirePublicHttpUrl(value, field);
}
