import type { PackagingAddonDto } from '@bouquet-one/contracts';
import { resolvePricedOptions } from './product-options.util';
import {
  directoryDecorationGroups,
  pickDecorationDefaults,
  withDirectoryDecorationRows,
  type RoseDecorationDefaults,
} from './rose-decoration.util';

const floristShade = (addonId: string) => ({
  id: `${addonId}-florist`,
  name: 'На выбор флориста',
  hex: null,
  system: true,
  active: true,
  sortOrder: 0,
});

const addon = (
  over: Partial<PackagingAddonDto> & Pick<PackagingAddonDto, 'id' | 'name' | 'kind'>,
): PackagingAddonDto => ({
  pricingMode: 'FIXED',
  surchargeMinor: '250',
  tiers: [],
  illustrationUrl: null,
  shades: [floristShade(over.id)],
  erpSku: null,
  active: true,
  sortOrder: 0,
  version: 1,
  createdAt: '2026-12-08T00:00:00.000Z',
  updatedAt: '2026-12-08T00:00:00.000Z',
  ...over,
});

const RIBBON = addon({ id: 'a-ribbon', name: 'Лента', kind: 'RIBBON', erpSku: 'LENTA-01' });
const WRAP = addon({
  id: 'a-wrap',
  name: 'Упаковка',
  kind: 'PACKAGING',
  surchargeMinor: '400',
  erpSku: 'UPAK-01',
});

const defaults = (): RoseDecorationDefaults => pickDecorationDefaults([RIBBON, WRAP]);

const roseGroup = (id: string, addonId: string, kind: 'RIBBON' | 'PACKAGING', active = true) => ({
  id,
  productId: 'p1',
  name: kind === 'RIBBON' ? 'Лента' : 'Упаковка',
  selection: 'SINGLE' as const,
  required: true,
  sortOrder: 0,
  values: [
    {
      id: `${id}-v1`,
      groupId: id,
      addonId,
      addonKind: kind,
      illustrationUrl: null,
      shades: [],
      name: 'Лента магазина',
      erpSku: null,
      surchargeMinor: '900',
      pricingMode: 'FIXED' as const,
      tiers: [],
      chargeMode: 'PER_LINE' as const,
      sortOrder: 0,
      active,
      variantSurcharges: {},
    },
  ],
});

describe('pickDecorationDefaults', () => {
  it('takes the first active row of each kind and ignores other directory kinds', () => {
    const picked = pickDecorationDefaults([
      addon({ id: 'other', name: 'Ваза', kind: 'OTHER' }),
      addon({ id: 'r1', name: 'Атласная', kind: 'RIBBON' }),
      addon({ id: 'r2', name: 'К кружеву', kind: 'RIBBON' }),
      addon({ id: 'w1', name: 'Крафт', kind: 'PACKAGING' }),
    ]);
    expect(picked.ribbon?.id).toBe('r1');
    expect(picked.packaging?.id).toBe('w1');
  });

  it('leaves a missing kind null instead of inventing one', () => {
    expect(pickDecorationDefaults([RIBBON]).packaging).toBeNull();
    expect(pickDecorationDefaults([])).toEqual({ ribbon: null, packaging: null });
  });
});

describe('directoryDecorationGroups', () => {
  it('gives a rose the directory ribbon and packaging without any product configuration', () => {
    const groups = directoryDecorationGroups({ id: 'p1', productKind: 'STEM' }, defaults());
    expect(groups).not.toBeNull();
    expect(groups?.map((group) => group.name)).toEqual(['Лента', 'Упаковка']);
    const [ribbon, wrap] = groups!;
    // The ids are the directory rows, so the storefront/cart/snapshot pipeline needs no new field.
    expect(ribbon?.id).toBe('packaging:a-ribbon');
    expect(ribbon?.values[0]?.id).toBe('a-ribbon');
    expect(ribbon?.values[0]?.addonId).toBe('a-ribbon');
    expect(ribbon?.values[0]?.surchargeMinor).toBe('250');
    expect(wrap?.values[0]?.surchargeMinor).toBe('400');
    // One decoration per composition, and it is never optional for a rose.
    expect(ribbon?.selection).toBe('SINGLE');
    expect(ribbon?.required).toBe(true);
    expect(ribbon?.sortOrder).toBeLessThan(wrap!.sortOrder);
    expect(ribbon?.values[0]?.shades.map((shade) => shade.name)).toEqual(['На выбор флориста']);
  });

  it('never leaks the ERP article into a public DTO', () => {
    const groups = directoryDecorationGroups({ id: 'p1', productKind: 'STEM' }, defaults());
    expect(groups?.map((group) => group.values[0]?.erpSku)).toEqual([null, null]);
  });

  it('keeps a decoration the shop still maintains on the product and fills only the gap', () => {
    const groups = directoryDecorationGroups(
      { id: 'p1', productKind: 'STEM', optionGroups: [roseGroup('g1', 'a-ribbon', 'RIBBON')] },
      defaults(),
    );
    expect(groups?.map((group) => group.id)).toEqual(['g1', 'packaging:a-wrap']);
    // The product row keeps its own price — nothing configured before this change moves.
    expect(groups?.[0]?.values[0]?.id).toBe('g1-v1');
    expect(groups?.[0]?.values[0]?.surchargeMinor).toBe('900');
  });

  it('replaces a decoration value the shop switched off', () => {
    const groups = directoryDecorationGroups(
      {
        id: 'p1',
        productKind: 'STEM',
        optionGroups: [roseGroup('g1', 'a-ribbon', 'RIBBON', false)],
      },
      defaults(),
    );
    expect(groups?.map((group) => group.id)).toEqual([
      'g1',
      'packaging:a-ribbon',
      'packaging:a-wrap',
    ]);
  });

  it('leaves a non-rose product alone', () => {
    expect(directoryDecorationGroups({ id: 'p1', productKind: 'BOUQUET' }, defaults())).toBeNull();
    expect(
      directoryDecorationGroups({ id: 'p1', productKind: 'COMPOSITION' }, defaults()),
    ).toBeNull();
  });

  it('changes nothing when the directory has no decoration', () => {
    expect(
      directoryDecorationGroups(
        { id: 'p1', productKind: 'STEM' },
        { ribbon: null, packaging: null },
      ),
    ).toBeNull();
    expect(directoryDecorationGroups({ id: 'p1', productKind: 'STEM' }, undefined)).toBeNull();
  });
});

describe('withDirectoryDecorationRows', () => {
  it('feeds the price resolver the directory rows with bigint money and the ERP article', () => {
    const rows = withDirectoryDecorationRows([], { id: 'p1', productKind: 'STEM' }, defaults());
    expect(rows.map((row) => row.id)).toEqual(['a-ribbon', 'a-wrap']);
    expect(rows[0]?.surchargeMinor).toBe(250n);
    expect(rows[0]?.erpSku).toBe('LENTA-01');
    expect(rows[1]?.group).toEqual({
      id: 'packaging:a-wrap',
      name: 'Упаковка',
      productId: 'p1',
      selection: 'SINGLE',
      required: true,
    });
  });

  it('keeps directory tier pricing for a tiered addon', () => {
    const tiered = addon({
      id: 'a-tier',
      name: 'Упаковка',
      kind: 'PACKAGING',
      pricingMode: 'TIERED',
      surchargeMinor: '0',
      tiers: [
        { maxBaseMinor: '10000', surchargeMinor: '300', sortOrder: 0 },
        { maxBaseMinor: null, surchargeMinor: '600', sortOrder: 1 },
      ],
    });
    const rows = withDirectoryDecorationRows(
      [],
      { id: 'p1', productKind: 'STEM' },
      {
        ribbon: null,
        packaging: tiered,
      },
    );
    expect(rows[0]?.pricingMode).toBe('TIERED');
    expect(rows[0]?.tiers).toHaveLength(2);
  });

  it('does not duplicate a kind the product already carries and skips non-roses', () => {
    const legacy = withDirectoryDecorationRows(
      [
        {
          id: 'legacy-1',
          name: 'Крафт',
          surchargeMinor: 500n,
          pricingMode: 'FIXED',
          tiers: [],
          chargeMode: 'PER_LINE',
          active: true,
          addonKind: 'PACKAGING',
          shades: [],
          group: {
            id: 'g1',
            name: 'Упаковка',
            productId: 'p1',
            selection: 'SINGLE',
            required: false,
          },
          variantPrices: [],
        },
      ],
      { id: 'p1', productKind: 'STEM' },
      defaults(),
    );
    expect(legacy.map((row) => row.id)).toEqual(['legacy-1', 'a-ribbon']);
    expect(
      withDirectoryDecorationRows([], { id: 'p1', productKind: 'BOUQUET' }, defaults()),
    ).toEqual([]);
  });
});

/** The rule that actually matters: a bare rose must be buyable and priced like a configured one. */
describe('checkout pricing of a directory decoration', () => {
  const values = () =>
    withDirectoryDecorationRows([], { id: 'p1', productKind: 'STEM' }, defaults());

  it('defaults a rose with no chosen decoration to the ribbon at the florist shade', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: [],
      values: values(),
      baseLineMinor: 10000n,
      productKind: 'STEM',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.selections).toHaveLength(1);
    expect(result.selections[0]).toMatchObject({
      valueId: 'a-ribbon',
      valueName: 'Лента',
      surchargeMinor: 250n,
      erpSku: 'LENTA-01',
      shadeName: 'На выбор флориста',
    });
  });

  it('prices the packaging the buyer picked instead of the ribbon', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['a-wrap'],
      values: values(),
      baseLineMinor: 10000n,
      productKind: 'STEM',
      decorShade: { valueId: 'a-wrap', shadeId: 'a-wrap-florist' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.selections).toHaveLength(1);
    expect(result.selections[0]?.valueId).toBe('a-wrap');
    expect(result.selections[0]?.surchargeMinor).toBe(400n);
    expect(result.selections[0]?.shadeId).toBe('a-wrap-florist');
  });

  it('still refuses two decorations on one composition', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['a-ribbon', 'a-wrap'],
      values: values(),
      baseLineMinor: 10000n,
      productKind: 'STEM',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toBe('Оформление можно выбрать только одно');
  });

  it('rejects a shade of the other decoration', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['a-ribbon'],
      values: values(),
      baseLineMinor: 10000n,
      productKind: 'STEM',
      decorShade: { valueId: 'a-wrap', shadeId: 'a-wrap-florist' },
    });
    expect(result.ok).toBe(false);
  });

  it('resolves a tiered directory price against the flower line total', () => {
    const tiered = addon({
      id: 'a-tier',
      name: 'Упаковка',
      kind: 'PACKAGING',
      pricingMode: 'TIERED',
      surchargeMinor: '0',
      tiers: [
        { maxBaseMinor: '20000', surchargeMinor: '300', sortOrder: 0 },
        { maxBaseMinor: null, surchargeMinor: '600', sortOrder: 1 },
      ],
    });
    const resolve = (base: bigint) =>
      resolvePricedOptions({
        productId: 'p1',
        variantId: 'v1',
        optionValueIds: ['a-tier'],
        values: withDirectoryDecorationRows(
          [],
          { id: 'p1', productKind: 'STEM' },
          {
            ribbon: null,
            packaging: tiered,
          },
        ),
        baseLineMinor: base,
        productKind: 'STEM',
      });
    const cheap = resolve(15000n);
    const expensive = resolve(25000n);
    expect(cheap.ok && cheap.selections[0]?.surchargeMinor).toBe(300n);
    expect(expensive.ok && expensive.selections[0]?.surchargeMinor).toBe(600n);
  });
});
