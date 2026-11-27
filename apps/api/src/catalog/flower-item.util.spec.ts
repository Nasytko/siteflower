import {
  flowerItemDisplayName,
  flowerItemIdentityKey,
  suggestProductNameFromComposition,
} from '@bouquet-one/contracts';
import { buildFlowerItemFields, toFlowerItemDto, type FlowerItemRow } from './flower-item.util';

describe('flowerItem helpers', () => {
  it('builds stable identity keys with null parts as _ (includes form)', () => {
    expect(
      flowerItemIdentityKey({
        flowerTypeId: 'type-1',
        flowerFormId: null,
        flowerVarietyId: 'var-1',
        flowerOriginId: null,
        stemLengthCm: 70,
      }),
    ).toBe('type-1|_|var-1|_|70');
  });

  it('formats display names for manager UI', () => {
    expect(
      flowerItemDisplayName({
        typeName: 'Хризантема',
        varietyName: 'Бигуди',
        originName: 'Эквадор',
        stemLengthCm: 70,
      }),
    ).toBe('Хризантема «Бигуди», 70 см');
  });

  it('suggests mono and mixed product names', () => {
    expect(
      suggestProductNameFromComposition([
        {
          displayName: 'Хризантема Бигуди 70 см Эквадор',
          typeName: 'Хризантема',
          varietyName: 'Бигуди',
        },
      ]),
    ).toBe('Хризантема «Бигуди»');
    expect(
      suggestProductNameFromComposition([
        { displayName: 'Роза', typeName: 'Роза' },
        { displayName: 'Эустома', typeName: 'Эустома' },
      ]),
    ).toBe('Букет из роз и эустомы');
  });

  it('derives slug and identity from type/form/variety/origin/stem', () => {
    const fields = buildFlowerItemFields({
      flowerTypeId: 't1',
      flowerFormId: 'f1',
      flowerVarietyId: 'v1',
      flowerOriginId: 'o1',
      stemLengthCm: 60,
      typeName: 'Роза',
      formName: 'Классическая',
      varietyName: 'Мондиаль',
      originName: 'Эквадор',
    });
    expect(fields.identityKey).toBe('t1|f1|v1|o1|60');
    expect(fields.name).toBe('Роза Классическая «Мондиаль», 60 см');
    expect(fields.slug.length).toBeGreaterThan(0);
  });

  it('maps FlowerItemRow onto FlowerItemDto', () => {
    const row = {
      id: 'fi1',
      flowerTypeId: 't1',
      flowerFormId: null,
      flowerVarietyId: 'v1',
      flowerOriginId: null,
      stemLengthCm: 60,
      imageUrl: null,
      identityKey: 't1|_|v1|_|60',
      slug: 'roza-mondial',
      name: 'Роза Мондиаль 60 см',
      sortOrder: 0,
      visibility: 'VISIBLE' as const,
      version: 1,
      flowerType: { id: 't1', slug: 'roza', name: 'Роза' },
      flowerForm: null,
      flowerVariety: { id: 'v1', slug: 'mondial', name: 'Мондиаль' },
      flowerOrigin: null,
    } satisfies FlowerItemRow;
    const dto = toFlowerItemDto(row);
    expect(dto.id).toBe('fi1');
    expect(dto.flowerVariety?.name).toBe('Мондиаль');
    expect(dto).not.toHaveProperty('color');
    expect(dto).not.toHaveProperty('colorId');
  });
});
