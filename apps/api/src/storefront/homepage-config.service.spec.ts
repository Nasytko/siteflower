import { BadRequestException } from '@nestjs/common';
import {
  migrateLegacyHomepageConfig,
  parseHomepageConfig,
} from './homepage-config.service';

const LEGACY_HOMEPAGE_CONFIG = {
  hero: {
    title: 'Букеты с доставкой',
    subtitle: 'Свежие цветы',
    imageUrl: '/media/hero.jpg',
    ctaLabel: 'В каталог',
    ctaHref: '/catalog/bouquets',
  },
  heroSlides: [
    {
      id: 'main',
      title: 'Букеты с доставкой',
      subtitle: 'Свежие цветы',
      imageUrl: '/media/hero.jpg',
      mobileImageUrl: null,
      ctaLabel: 'В каталог',
      ctaHref: '/catalog/bouquets',
      enabled: true,
      sortOrder: 10,
      startsAt: null,
      endsAt: null,
      layoutHeight: 'tall',
      overlayStrength: 'strong',
    },
  ],
  sections: [
    {
      id: 'promotions',
      kind: 'promotions',
      enabled: true,
      heading: 'Акции',
      sortOrder: 10,
      viewAllHref: '/akcii',
      limit: 8,
    },
  ],
  discoveryTiles: [],
  perks: [{ id: 'perk-1', title: 'Доставка сегодня', enabled: true, sortOrder: 10 }],
  seoTitle: 'SEO title',
  seoDescription: 'SEO description',
  h1: 'H1',
};

describe('homepage config parse/migrate', () => {
  it('migrates rich legacy slides to image-only config', () => {
    const migrated = migrateLegacyHomepageConfig(LEGACY_HOMEPAGE_CONFIG) as {
      heroSlides: Array<{ id: string; imageUrl: string | null }>;
      seoTitle: string | null;
    };
    expect(migrated.heroSlides).toEqual([
      { id: 'main', imageUrl: '/media/hero.jpg', enabled: true, sortOrder: 10 },
    ]);
    expect(migrated.seoTitle).toBe('SEO title');
    expect('sections' in migrated).toBe(false);
  });

  it('synthesizes a slide from legacy hero when heroSlides missing', () => {
    const migrated = migrateLegacyHomepageConfig({
      hero: {
        title: 'Hero',
        subtitle: 'Sub',
        imageUrl: '/media/from-hero.jpg',
        ctaLabel: 'Go',
        ctaHref: '/catalog/bouquets',
      },
    }) as { heroSlides: Array<{ imageUrl: string | null }> };
    expect(migrated.heroSlides[0]?.imageUrl).toBe('/media/from-hero.jpg');
  });

  it('parseHomepageConfig write rejects enabled slide without image', () => {
    expect(() =>
      parseHomepageConfig(
        {
          heroSlides: [{ id: 'main', imageUrl: null, enabled: true, sortOrder: 10 }],
        },
        'write',
      ),
    ).toThrow(BadRequestException);
  });

  it('parseHomepageConfig read tolerates empty image when disabled', () => {
    const parsed = parseHomepageConfig(
      {
        heroSlides: [{ id: 'main', imageUrl: null, enabled: false, sortOrder: 10 }],
      },
      'read',
    );
    expect(parsed.heroSlides[0]?.enabled).toBe(false);
  });
});
