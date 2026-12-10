import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  PackagingAddonShadeDto,
  ProductOptionGroupDto,
  ProductOptionValueDto,
} from '@bouquet-one/contracts';
import {
  ROSE_DECOR_LABELS,
  ROSE_DECOR_SUMMARY,
  decorChoiceFrom,
  decorChoiceFromLine,
  decorDisplayLabels,
  decorFooterSummary,
  decorShadeKey,
  decorShadeParam,
  decorValueIds,
  defaultShade,
  offerableShades,
  pickDefaultDecor,
  quoteRoseDecor,
  roseDecorOptions,
  selectDecorOption,
  shadeLabel,
  singleDecorOptionIds,
  withDefaultDecor,
} from './rose-decoration';

const florist: PackagingAddonShadeDto = {
  id: 'sh-florist',
  name: 'На выбор флориста',
  hex: null,
  system: true,
  active: true,
  sortOrder: -1,
};
const cream: PackagingAddonShadeDto = {
  id: 'sh-cream',
  name: 'Кремовая',
  hex: '#d8c3a5',
  system: false,
  active: true,
  sortOrder: 1,
};
const off: PackagingAddonShadeDto = {
  id: 'sh-off',
  name: 'Снята с продажи',
  hex: '#111111',
  system: false,
  active: false,
  sortOrder: 2,
};

function value(
  id: string,
  name: string,
  surchargeMinor: string,
  extra: Partial<ProductOptionValueDto> = {},
): ProductOptionValueDto {
  return {
    id,
    groupId: 'g',
    addonId: null,
    addonKind: null,
    illustrationUrl: null,
    shades: [],
    name,
    erpSku: null,
    surchargeMinor,
    pricingMode: 'FIXED',
    tiers: [],
    chargeMode: 'PER_LINE',
    sortOrder: 0,
    active: true,
    variantSurcharges: {},
    ...extra,
  };
}

function group(id: string, name: string, values: ProductOptionValueDto[]): ProductOptionGroupDto {
  return { id, productId: 'p', name, selection: 'SINGLE', required: true, sortOrder: 0, values };
}

const ribbonGroup = group('g-ribbon', 'Лента', [
  value('v-ribbon-satin', 'Атласная', '300', {
    addonKind: 'RIBBON',
    shades: [florist, cream, off],
  }),
  value('v-ribbon', 'Лента', '200', { addonKind: 'RIBBON', shades: [florist, cream, off] }),
]);
const wrapGroup = group('g-wrap', 'Упаковка', [
  value('v-wrap', 'Крафт', '900', { addonKind: 'PACKAGING', shades: [florist, cream] }),
]);
const groups = [ribbonGroup, wrapGroup];

test('roseDecorOptions: cheapest value per kind, keyed by the directory not the name', () => {
  const options = roseDecorOptions(groups, 'v1', 6750n);
  assert.equal(options.ribbon?.value.id, 'v-ribbon');
  assert.equal(options.wrap?.value.id, 'v-wrap');
  assert.deepEqual(
    options.ribbon?.shades.map((shade) => shade.id),
    ['sh-florist', 'sh-cream'],
  );
});

test('roseDecorOptions: TIERED packaging is compared by its resolved line price', () => {
  const tiered = group('g-wrap', 'Упаковка', [
    value('v-wrap-cheap', 'Плёнка', '0', {
      addonKind: 'PACKAGING',
      pricingMode: 'TIERED',
      tiers: [
        { maxBaseMinor: '6000', surchargeMinor: '1200', sortOrder: 0 },
        { maxBaseMinor: null, surchargeMinor: '150', sortOrder: 1 },
      ],
    }),
  ]);
  const small = roseDecorOptions([ribbonGroup, tiered], 'v1', 3000n);
  assert.equal(
    small.wrap?.value.id,
    'v-wrap-cheap',
    '150 < 200 ribbon is not the point — wrap exists',
  );
  const options = roseDecorOptions([tiered], 'v1', 3000n);
  assert.equal(options.wrap?.value.id, 'v-wrap-cheap');
});

test('decor kind falls back to the name only for legacy rows without a directory link', () => {
  // Renaming a ribbon addon to «Упаковка» must not turn it into packaging (§ addonKind wins).
  const renamed = group('g', 'Упаковка', [value('v', 'Упаковка', '200', { addonKind: 'RIBBON' })]);
  assert.equal(roseDecorOptions([renamed], 'v1').ribbon?.value.id, 'v');
  assert.equal(roseDecorOptions([renamed], 'v1').wrap, undefined);

  const legacy = group('g', 'Оформление', [value('v-l', 'Лента атласная', '200')]);
  assert.equal(roseDecorOptions([legacy], 'v1').ribbon?.kind, 'ribbon');
  const legacyWrap = group('g', 'Оформление', [value('v-w', 'Крафт', '200')]);
  assert.equal(roseDecorOptions([legacyWrap], 'v1').wrap?.kind, 'wrap');
});

test('offerableShades: the florist choice is always offered and always first', () => {
  const shades = offerableShades([cream, { ...florist, active: false }, off]);
  assert.deepEqual(
    shades.map((shade) => shade.id),
    ['sh-florist', 'sh-cream'],
  );
  assert.equal(
    defaultShade({ kind: 'ribbon', group: ribbonGroup, value: ribbonGroup.values[1]!, shades })?.id,
    'sh-florist',
  );
});

test('pickDefaultDecor: the CTA never waits on a manual choice (§ 4)', () => {
  const choice = pickDefaultDecor(roseDecorOptions(groups, 'v1'));
  assert.equal(choice?.kind, 'ribbon');
  assert.equal(choice?.shade?.id, 'sh-florist');
  const wrapOnly = pickDefaultDecor(roseDecorOptions([wrapGroup], 'v1'));
  assert.equal(wrapOnly?.kind, 'wrap');
  assert.equal(pickDefaultDecor(roseDecorOptions([], 'v1')), null);
});

test('quoteRoseDecor: one decoration per composition whatever the stem count (§ 5)', () => {
  const choice = pickDefaultDecor(roseDecorOptions(groups, 'v1', 10_000n))!;
  const three = quoteRoseDecor({ unitMinor: 450n, qty: 3, choice, variantId: 'v1' });
  const hundred = quoteRoseDecor({ unitMinor: 450n, qty: 100, choice, variantId: 'v1' });
  assert.equal(three.decorMinor, 200n);
  assert.equal(hundred.decorMinor, 200n);
  assert.equal(three.totalMinor, 450n * 3n + 200n);
  assert.equal(hundred.totalMinor, 450n * 100n + 200n);
});

test('decorShadeParam and decorShadeKey keep two shades apart (§ 10)', () => {
  const option = roseDecorOptions(groups, 'v1').ribbon!;
  const choice = { kind: 'ribbon' as const, option, shade: cream };
  assert.deepEqual(decorShadeParam(choice), { valueId: 'v-ribbon', shadeId: 'sh-cream' });
  assert.equal(decorShadeKey(decorShadeParam(choice)), 'v-ribbon#sh-cream');
  assert.equal(decorShadeKey(null), '');
  const floristChoice = { kind: 'ribbon' as const, option, shade: florist };
  assert.notEqual(
    decorShadeKey(decorShadeParam(floristChoice)),
    decorShadeKey(decorShadeParam(choice)),
  );
});

test('selectDecorOption: choosing packaging drops the ribbon even from another group (§ 3)', () => {
  const options = Object.values(roseDecorOptions(groups, 'v1'));
  const wrap = options.find((option) => option.kind === 'wrap')!;
  const next = selectDecorOption({ 'g-ribbon': ['v-ribbon'] }, options, wrap);
  assert.deepEqual(next['g-ribbon'], []);
  assert.deepEqual(next['g-wrap'], ['v-wrap']);

  const back = selectDecorOption(
    next,
    options,
    options.find((option) => option.kind === 'ribbon')!,
  );
  assert.deepEqual(back['g-wrap'], []);
  assert.deepEqual(back['g-ribbon'], ['v-ribbon']);
});

test('withDefaultDecor: a selection without a decoration gets the mandatory ribbon', () => {
  const options = Object.values(roseDecorOptions(groups, 'v1'));
  const next = withDefaultDecor({ 'g-ribbon': [], 'g-wrap': [] }, options);
  assert.deepEqual(next['g-ribbon'], ['v-ribbon']);
  assert.deepEqual(next['g-wrap'] ?? [], []);
  // An existing packaging choice is respected, never overwritten by the ribbon.
  const kept = withDefaultDecor({ 'g-wrap': ['v-wrap'] }, options);
  assert.deepEqual(kept['g-wrap'], ['v-wrap']);
  assert.deepEqual(kept['g-ribbon'] ?? [], []);
});

test('decorChoiceFrom: the visible choice follows the group selection', () => {
  const options = Object.values(roseDecorOptions(groups, 'v1'));
  const choice = decorChoiceFrom({ 'g-wrap': ['v-wrap'] }, options, cream.id);
  assert.equal(choice?.kind, 'wrap');
  assert.equal(choice?.shade?.id, 'sh-cream');
  // A shade id belonging to the other kind never sticks after switching.
  const switched = decorChoiceFrom({ 'g-wrap': ['v-wrap'] }, options, 'unknown');
  assert.equal(switched?.shade?.id, 'sh-florist');
  assert.equal(decorChoiceFrom({}, options, null), null);
});

test('decorChoiceFromLine restores a stored cart line (§ 10 editing)', () => {
  const choice = decorChoiceFromLine(
    {
      variantId: 'v1',
      optionValueIds: ['v-wrap'],
      decorShade: { valueId: 'v-wrap', shadeId: 'sh-cream' },
    },
    groups,
    9900n,
  );
  assert.equal(choice?.kind, 'wrap');
  assert.equal(choice?.shade?.id, 'sh-cream');
  assert.deepEqual(decorDisplayLabels(choice, 900n), {
    decorName: 'Упаковка',
    shadeName: 'Кремовая',
    shadeHex: '#d8c3a5',
    decorTotalMinor: '900',
  });
  // A legacy line without any decoration still resolves to the ribbon the server will add.
  const legacy = decorChoiceFromLine({ variantId: 'v1' }, groups);
  assert.equal(legacy?.kind, 'ribbon');
  assert.equal(legacy?.shade?.id, 'sh-florist');
  assert.deepEqual(decorDisplayLabels(legacy, 0n).decorTotalMinor, undefined);
  assert.equal(decorChoiceFromLine({ variantId: 'v1' }, []), null);
});

test('singleDecorOptionIds removes the decoration a stale cart stacked (§ 3)', () => {
  assert.deepEqual(
    [...decorValueIds(groups)].sort(),
    ['v-ribbon', 'v-ribbon-satin', 'v-wrap'],
    'every value of both decoration groups counts, not only the offered cheapest one',
  );
  // A cart written while the shelf still auto-filled the second required decoration group.
  assert.deepEqual(singleDecorOptionIds(['v-ribbon', 'v-wrap', 'v-height'], groups, 'v-ribbon'), [
    'v-height',
    'v-ribbon',
  ]);
  // Switching to the packaging replaces the ribbon instead of adding to it.
  assert.deepEqual(singleDecorOptionIds(['v-ribbon-satin'], groups, 'v-wrap'), ['v-wrap']);
  // Nothing stored yet, and a value the catalogue dropped is not a decoration.
  assert.deepEqual(singleDecorOptionIds([], groups, 'v-wrap'), ['v-wrap']);
  assert.deepEqual(singleDecorOptionIds(['v-gone', 'v-wrap'], groups, 'v-ribbon'), [
    'v-gone',
    'v-ribbon',
  ]);
  assert.deepEqual(singleDecorOptionIds(['v-ribbon'], [], 'v-ribbon'), ['v-ribbon']);
});

test('labels and footer copy (§ 8)', () => {
  const option = roseDecorOptions(groups, 'v1').ribbon!;
  assert.equal(shadeLabel({ kind: 'ribbon', option, shade: florist }), 'на выбор флориста');
  assert.equal(shadeLabel({ kind: 'ribbon', option, shade: cream }), 'кремовая');
  assert.equal(shadeLabel(null), null);
  assert.equal(decorFooterSummary(1, { kind: 'wrap', option, shade: cream }), '1 ветка + упаковка');
  assert.equal(decorFooterSummary(2, null), '2 ветки');
  assert.equal(
    decorFooterSummary(11, { kind: 'ribbon', option, shade: florist }),
    '11 веток + лента',
  );
  assert.deepEqual(ROSE_DECOR_LABELS, { ribbon: 'Лента', wrap: 'Упаковка' });
  assert.deepEqual(ROSE_DECOR_SUMMARY, { ribbon: 'лента', wrap: 'упаковка' });
});
