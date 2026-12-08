import { rulesToFilters } from './catalog-match.service';

describe('catalog page rules → ProductListFilters', () => {
  it('maps chrysanthemum bouquet mono rule', () => {
    const filters = rulesToFilters({
      productKinds: ['BOUQUET'],
      flowerTypeIds: ['ft-chrys'],
      compositionKinds: ['MONO'],
    });
    expect(filters.productKinds).toEqual(['BOUQUET']);
    expect(filters.flowerTypeIds).toEqual(['ft-chrys']);
    expect(filters.compositionKinds).toEqual(['MONO']);
  });

  it('ignores legacy color keys in stored rules', () => {
    const filters = rulesToFilters({
      productKinds: ['BOUQUET'],
      flowerTypeSlugs: ['rozy'],
      componentColorSlugs: ['belyy'],
      colorSlugs: ['belyy'],
    });
    expect(filters.flowerTypeSlugs).toEqual(['rozy']);
    expect(filters).not.toHaveProperty('componentColorSlugs');
    expect(filters).not.toHaveProperty('colorSlugs');
  });

  it('drops legacy occasion/recipient rule keys and unmapped aliases', () => {
    const filters = rulesToFilters({
      dominantFlowerTypeSlug: 'hrizantema',
      recipientIds: ['rec-1'],
      occasionSlugs: ['den-rozhdeniya'],
    });
    expect(filters).not.toHaveProperty('dominantFlowerTypeSlug');
    expect(filters).not.toHaveProperty('recipientIds');
    expect(filters).not.toHaveProperty('occasionSlugs');
  });

  it('maps product-facing aliases contains/only/compositionType', () => {
    const contains = rulesToFilters({
      containsFlowerType: 'roza',
      compositionType: 'MIXED',
      productKinds: ['BOUQUET'],
    });
    expect(contains.flowerTypeSlugs).toEqual(['roza']);
    expect(contains.compositionKinds).toEqual(['MIXED']);

    const only = rulesToFilters({
      onlyFlowerType: 'roza',
      productKinds: ['BOUQUET'],
    });
    expect(only.onlyFlowerTypeSlugs).toEqual(['roza']);
    expect(only.flowerTypeSlugs).toBeUndefined();
  });

  it('maps flowerForm on the same component as type', () => {
    const filters = rulesToFilters({
      flowerTypeSlugs: ['roza'],
      flowerFormSlugs: ['kustovaya'],
    });
    expect(filters.flowerFormSlugs).toEqual(['kustovaya']);
    expect(filters.flowerTypeSlugs).toEqual(['roza']);
  });

  it('maps traitKeys for authorial and similar managed traits', () => {
    const filters = rulesToFilters({
      productKinds: ['BOUQUET'],
      traitKeys: ['AUTHORIAL'],
    });
    expect(filters.traitKeys).toEqual(['AUTHORIAL']);
  });
});
