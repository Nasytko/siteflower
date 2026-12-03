import { BadRequestException } from '@nestjs/common';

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
