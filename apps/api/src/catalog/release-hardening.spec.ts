import { gateListingFiltersByEnabledKeys } from '@bouquet-one/contracts';

describe('gateListingFiltersByEnabledKeys', () => {
  it('keeps enabled facets and drops disabled ones', () => {
    const gated = gateListingFiltersByEnabledKeys(
      {
        flowerOriginSlugs: ['ecuador'],
        flowerTypeSlugs: ['roza'],
        promotionalOnly: true,
        heightCm: { lte: 50 },
      },
      ['flower_type', 'promo'],
    );
    expect(gated.flowerTypeSlugs).toEqual(['roza']);
    expect(gated.promotionalOnly).toBe(true);
    expect(gated.flowerOriginSlugs).toBeUndefined();
    expect(gated.heightCm).toBeUndefined();
  });

  it('keeps price bounds even when price key is not in the pool', () => {
    const gated = gateListingFiltersByEnabledKeys(
      { minPriceMinor: '1000', maxPriceMinor: '5000', flowerTypeSlugs: ['roza'] },
      ['promo'],
    );
    expect(gated.minPriceMinor).toBe('1000');
    expect(gated.maxPriceMinor).toBe('5000');
    expect(gated.flowerTypeSlugs).toBeUndefined();
  });
});