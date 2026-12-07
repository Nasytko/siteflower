import { BadRequestException } from '@nestjs/common';
import {
  coercePublicHttpUrl,
  optionalPublicHttpUrl,
  optionalPublicMediaUrl,
  requirePublicMediaUrl,
} from './public-media-url.util';

describe('public media URL validation', () => {
  it('accepts same-origin paths and https URLs', () => {
    expect(requirePublicMediaUrl('/media/hero.jpg', 'imageUrl')).toBe('/media/hero.jpg');
    expect(requirePublicMediaUrl('https://cdn.example.com/a.jpg', 'imageUrl')).toContain(
      'https://',
    );
  });

  it('rejects protocol-relative and non-http schemes', () => {
    expect(() => requirePublicMediaUrl('//evil.example/x', 'imageUrl')).toThrow(
      BadRequestException,
    );
    expect(() => requirePublicMediaUrl('javascript:alert(1)', 'imageUrl')).toThrow(
      BadRequestException,
    );
  });

  it('optionalPublicMediaUrl maps blank to null', () => {
    expect(optionalPublicMediaUrl('  ', 'imageUrl')).toBeNull();
    expect(optionalPublicMediaUrl(null, 'imageUrl')).toBeNull();
  });
});

// telegramUrl / instagramUrl / whatsappUrl are rendered straight into href.
describe('optionalPublicHttpUrl (CMS contact links)', () => {
  it('maps blank to null and trims accepted values', () => {
    expect(optionalPublicHttpUrl(undefined, 'telegramUrl')).toBeNull();
    expect(optionalPublicHttpUrl(null, 'telegramUrl')).toBeNull();
    expect(optionalPublicHttpUrl('   ', 'telegramUrl')).toBeNull();
    expect(optionalPublicHttpUrl(' https://t.me/buket_n1 ', 'telegramUrl')).toBe(
      'https://t.me/buket_n1',
    );
  });

  it('rejects stored-XSS schemes', () => {
    for (const value of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'java\tscript:alert(1)',
      'data:text/html,<script>1</script>',
      'vbscript:msgbox(1)',
    ]) {
      expect(() => optionalPublicHttpUrl(value, 'telegramUrl')).toThrow(BadRequestException);
    }
  });

  it('rejects relative and protocol-relative destinations', () => {
    expect(() => optionalPublicHttpUrl('//evil.example/tg', 'telegramUrl')).toThrow(
      BadRequestException,
    );
    expect(() => optionalPublicHttpUrl('/catalog/bouquets', 'telegramUrl')).toThrow(
      BadRequestException,
    );
    expect(() => optionalPublicHttpUrl('mailto://a@b.example', 'telegramUrl')).toThrow(
      BadRequestException,
    );
  });

  it('upgrades legacy bare hosts instead of blocking the whole form', () => {
    expect(optionalPublicHttpUrl('t.me/buket_n1', 'telegramUrl')).toBe('https://t.me/buket_n1');
    expect(optionalPublicHttpUrl('www.instagram.com/buket_n1/', 'instagramUrl')).toBe(
      'https://www.instagram.com/buket_n1/',
    );
    // Scheme-qualified input is left untouched, only trimmed.
    expect(optionalPublicHttpUrl('http://wa.me/79990000000', 'whatsappUrl')).toBe(
      'http://wa.me/79990000000',
    );
  });

  it('coercePublicHttpUrl never throws on legacy garbage', () => {
    expect(coercePublicHttpUrl('t.me/buket_n1')).toBe('https://t.me/buket_n1');
    expect(coercePublicHttpUrl('javascript:alert(1)')).toBeNull();
    expect(coercePublicHttpUrl('//evil.example/tg')).toBeNull();
    expect(coercePublicHttpUrl('   ')).toBeNull();
    expect(coercePublicHttpUrl(null)).toBeNull();
  });

  it('rejects values past the 500-char ceiling', () => {
    expect(() =>
      optionalPublicHttpUrl(`https://a.example/${'x'.repeat(500)}`, 'instagramUrl'),
    ).toThrow(BadRequestException);
  });
});
