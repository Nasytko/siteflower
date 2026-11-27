import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HOME_BUDGET_BANDS,
  WINTER_COLLECTION_TRAIT_KEY,
  defaultHomepageHeroSlides,
  isHomepageBannerHeight,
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

test('banner height presets and winter trait key are stable', () => {
  assert.equal(isHomepageBannerHeight('regular'), true);
  assert.equal(isHomepageBannerHeight('huge'), false);
  assert.equal(WINTER_COLLECTION_TRAIT_KEY, 'winter_collection');
  const slide = defaultHomepageHeroSlides()[0];
  assert.equal(slide?.layoutHeight, 'regular');
  assert.equal(slide?.overlayStrength, 'medium');
});
