import { resolvePricedOptions, type OptionValueRow } from './product-options.util';

const baseValue = (overrides: Partial<OptionValueRow> & Pick<OptionValueRow, 'id' | 'name'>): OptionValueRow => ({
  id: overrides.id,
  name: overrides.name,
  erpSku: overrides.erpSku ?? null,
  surchargeMinor: overrides.surchargeMinor ?? 100n,
  pricingMode: overrides.pricingMode ?? 'FIXED',
  tiers: overrides.tiers ?? [],
  chargeMode: overrides.chargeMode ?? 'PER_LINE',
  active: overrides.active ?? true,
  addonKind: overrides.addonKind ?? null,
  shades: overrides.shades ?? [],
  group: overrides.group ?? {
    id: 'g1',
    name: 'Упаковка',
    productId: 'p1',
    selection: 'SINGLE',
    required: false,
  },
  variantPrices: overrides.variantPrices ?? [],
});

describe('resolvePricedOptions', () => {
  it('applies variant surcharge override', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['o1'],
      values: [
        baseValue({
          id: 'o1',
          name: 'Крафт',
          surchargeMinor: 200n,
          variantPrices: [{ variantId: 'v1', surchargeMinor: 150n }],
        }),
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.selections[0]?.surchargeMinor).toBe(150n);
    }
  });

  it('rejects required group without selection', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: [],
      values: [
        baseValue({
          id: 'o1',
          name: 'Крафт',
          group: {
            id: 'g1',
            name: 'Упаковка',
            productId: 'p1',
            selection: 'SINGLE',
            required: true,
          },
        }),
      ],
    });
    expect(result.ok).toBe(false);
  });

  it('rejects inactive option values', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['o1'],
      values: [baseValue({ id: 'o1', name: 'Крафт', active: false })],
    });
    expect(result.ok).toBe(false);
  });

  it('rejects options belonging to another product', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['o1'],
      values: [
        baseValue({
          id: 'o1',
          name: 'Крафт',
          group: {
            id: 'g1',
            name: 'Упаковка',
            productId: 'p-other',
            selection: 'SINGLE',
            required: false,
          },
        }),
      ],
    });
    expect(result.ok).toBe(false);
  });

  it('rejects SINGLE group with two selected values', () => {
    const group = {
      id: 'g1',
      name: 'Упаковка',
      productId: 'p1',
      selection: 'SINGLE' as const,
      required: false,
    };
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['o1', 'o2'],
      values: [
        baseValue({ id: 'o1', name: 'Крафт', group }),
        baseValue({ id: 'o2', name: 'Премиум', group }),
      ],
    });
    expect(result.ok).toBe(false);
  });

  it('passes option erpSku into priced selections', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['o1'],
      values: [baseValue({ id: 'o1', name: 'Крафт', erpSku: 'WRAP-01' })],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.selections[0]?.erpSku).toBe('WRAP-01');
    }
  });

  it('resolves TIERED packaging from flower/stem line total', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['o1'],
      baseLineMinor: 7000n,
      values: [
        baseValue({
          id: 'o1',
          name: 'Упаковка',
          pricingMode: 'TIERED',
          surchargeMinor: 0n,
          tiers: [
            { maxBaseMinor: '6000', surchargeMinor: '800', sortOrder: 0 },
            { maxBaseMinor: '11000', surchargeMinor: '1000', sortOrder: 1 },
            { maxBaseMinor: null, surchargeMinor: '1500', sortOrder: 2 },
          ],
        }),
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.selections[0]?.surchargeMinor).toBe(1000n);
    }
  });
});

const ribbonGroup = {
  id: 'g-ribbon',
  name: 'Лента',
  productId: 'p1',
  selection: 'SINGLE' as const,
  required: true,
};
const wrapGroup = {
  id: 'g-wrap',
  name: 'Упаковка',
  productId: 'p1',
  selection: 'SINGLE' as const,
  required: true,
};
const florist = {
  id: 'sh-florist',
  name: 'На выбор флориста',
  hex: null,
  system: true,
  active: true,
  sortOrder: -1,
};
const cream = {
  id: 'sh-cream',
  name: 'Кремовая',
  hex: '#d8c3a5',
  system: false,
  active: true,
  sortOrder: 1,
};

const ribbon = (overrides: Partial<OptionValueRow> = {}) =>
  baseValue({
    id: 'v-ribbon',
    name: 'Лента',
    addonKind: 'RIBBON',
    surchargeMinor: 200n,
    shades: [florist, cream],
    group: { ...ribbonGroup },
    ...overrides,
  });

const packaging = (overrides: Partial<OptionValueRow> = {}) =>
  baseValue({
    id: 'v-wrap',
    name: 'Упаковка',
    addonKind: 'PACKAGING',
    surchargeMinor: 900n,
    shades: [florist, cream],
    group: { ...wrapGroup },
    ...overrides,
  });

describe('resolvePricedOptions — rose decoration (§ 2–§ 4, § 9)', () => {
  it('upgrades a legacy STEM line with no decoration to the mandatory ribbon', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: [],
      productKind: 'STEM',
      baseLineMinor: 7000n,
      values: [ribbon(), packaging()],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.selections.map((row) => row.valueId)).toEqual(['v-ribbon']);
      expect(result.selections[0]?.surchargeMinor).toBe(200n);
      expect(result.selections[0]?.shadeName).toBe('На выбор флориста');
    }
  });

  it('takes the ribbon shade from the database, not from the client name', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['v-ribbon'],
      productKind: 'STEM',
      decorShade: { valueId: 'v-ribbon', shadeId: 'sh-cream' },
      values: [ribbon(), packaging()],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.selections[0]).toMatchObject({
        shadeId: 'sh-cream',
        shadeName: 'Кремовая',
        shadeHex: '#d8c3a5',
      });
    }
  });

  it('rejects a shade that belongs to the other decoration kind', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['v-wrap'],
      productKind: 'STEM',
      decorShade: { valueId: 'v-ribbon', shadeId: 'sh-cream' },
      values: [ribbon(), packaging()],
    });
    expect(result).toEqual({
      ok: false,
      message: 'Оттенок выбран для другого варианта оформления',
    });
  });

  it('rejects a shade that an administrator deactivated', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['v-ribbon'],
      productKind: 'STEM',
      decorShade: { valueId: 'v-ribbon', shadeId: 'sh-old' },
      values: [ribbon(), packaging()],
    });
    expect(result).toEqual({
      ok: false,
      message: 'Выбранный оттенок недоступен — выберите другой',
    });
  });

  it('rejects two decorations at once so a ribbon can never be paid for twice', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['v-ribbon', 'v-wrap'],
      productKind: 'STEM',
      values: [ribbon(), packaging()],
    });
    expect(result).toEqual({ ok: false, message: 'Оформление можно выбрать только одно' });
  });

  it('charges the decoration once per composition, not per stem', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['v-wrap'],
      productKind: 'STEM',
      baseLineMinor: 7000n,
      values: [ribbon(), packaging()],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.selections[0]?.chargeMode).toBe('PER_LINE');
      expect(result.selections[0]?.surchargeMinor).toBe(900n);
    }
  });

  it('keeps packaging when the ribbon group is marked required', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['v-wrap'],
      productKind: 'STEM',
      values: [ribbon(), packaging()],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.selections.map((row) => row.valueId)).toEqual(['v-wrap']);
    }
  });

  it('still requires a non-decoration group that the buyer must answer', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['v-ribbon'],
      productKind: 'STEM',
      values: [
        ribbon(),
        packaging(),
        baseValue({
          id: 'v-card',
          name: 'Открытка',
          surchargeMinor: 300n,
          group: {
            id: 'g-card',
            name: 'Открытка',
            productId: 'p1',
            selection: 'SINGLE',
            required: true,
          },
        }),
      ],
    });
    expect(result).toEqual({ ok: false, message: 'Выберите опцию «Открытка»' });
  });

  it('leaves non-rose products alone — no decoration is forced on a bouquet', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: [],
      productKind: 'BOUQUET',
      values: [ribbon({ group: { ...ribbonGroup, required: false } }), packaging({ group: { ...wrapGroup, required: false } })],
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.selections).toEqual([]);
  });

  it('sells a rose with an empty decoration catalogue instead of refusing it', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: [],
      productKind: 'STEM',
      values: [baseValue({ id: 'v-vase', name: 'Ваза', addonKind: 'OTHER' })],
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.selections).toEqual([]);
  });

  it('falls back to packaging when the ribbon row is deactivated', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: [],
      productKind: 'STEM',
      values: [
        ribbon({ active: false, group: { ...ribbonGroup, required: false } }),
        packaging(),
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.selections.map((row) => row.valueId)).toEqual(['v-wrap']);
    }
  });

  it('never leaks an inactive shade into a new order', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: ['v-ribbon'],
      productKind: 'STEM',
      decorShade: { valueId: 'v-ribbon', shadeId: 'sh-off' },
      values: [
        ribbon({
          shades: [florist, cream, { ...cream, id: 'sh-off', name: 'Снята', active: false }],
        }),
        packaging(),
      ],
    });
    expect(result).toEqual({
      ok: false,
      message: 'Выбранный оттенок недоступен — выберите другой',
    });
  });

  it('still offers the system shade even if an administrator deactivated it', () => {
    const result = resolvePricedOptions({
      productId: 'p1',
      variantId: 'v1',
      optionValueIds: [],
      productKind: 'STEM',
      values: [ribbon({ shades: [{ ...florist, active: false }, cream] }), packaging()],
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.selections[0]?.shadeId).toBe('sh-florist');
  });
});
