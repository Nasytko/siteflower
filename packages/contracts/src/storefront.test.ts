import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HOME_BUDGET_BANDS,
  defaultHomepageConfig,
  defaultHomepageHeroSlides,
  homepageHeroSlidesForDisplay,
  isHomeBudgetBandId,
  priceInBudgetBand,
} from './storefront';

test('priceInBudgetBand uses half-open ranges', () => {
  assert.equal(priceInBudgetBand(4999n, 'lt50'), true);
  assert.equal(priceInBudgetBand(5000n, 'lt50'), false);
  assert.equal(priceInBudgetBand(5000n, '50-100'), true);
  assert.equal(priceInBudgetBand(9999n, '50-100'), true);
  assert.equal(priceInBudgetBand(10000n, '50-100'), false);
  assert.equal(priceInBudgetBand(20000n, 'gte200'), true);
  assert.equal(priceInBudgetBand(19999n, 'gte200'), false);
  assert.equal(priceInBudgetBand(12345n, 'all'), true);
});

test('home budget helpers recognize band ids', () => {
  assert.equal(HOME_BUDGET_BANDS.length, 5);
  assert.equal(isHomeBudgetBandId('lt50'), true);
  assert.equal(isHomeBudgetBandId('nope'), false);
});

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
