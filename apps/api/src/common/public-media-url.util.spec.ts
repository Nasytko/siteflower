import { BadRequestException } from '@nestjs/common';
import { optionalPublicMediaUrl, requirePublicMediaUrl } from './public-media-url.util';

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
