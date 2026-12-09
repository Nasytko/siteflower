import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultHomepageConfig,
  defaultHomepageHeroSlides,
  homepageHeroSlidesForDisplay,
} from './storefront';

test('default homepage config is image + SEO only', () => {
  const config = defaultHomepageConfig();
  assert.equal(config.heroSlides.length, 1);
  assert.ok(config.heroSlides[0]?.imageUrl);
  assert.equal(config.seoTitle, null);
  assert.equal(config.h1, null);
  assert.equal('sections' in config, false);
  assert.equal('perks' in config, false);
});

test('homepageHeroSlidesForDisplay keeps first by sortOrder', () => {
  const slides = homepageHeroSlidesForDisplay([
    { id: 'b', imageUrl: '/b.jpg', enabled: true, sortOrder: 20 },
    { id: 'a', imageUrl: '/a.jpg', enabled: true, sortOrder: 10 },
  ]);
  assert.equal(slides.length, 1);
  assert.equal(slides[0]?.id, 'a');
  assert.equal(defaultHomepageHeroSlides()[0]?.id, 'main');
});
