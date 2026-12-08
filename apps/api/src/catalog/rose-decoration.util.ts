/**
 * Rose decoration comes from the shop-wide directory, not from the product.
 *
 * A rose is assembled by the florist, so every rose is sold with exactly one decoration and the
 * product form no longer configures it: «Лента» and «Упаковка» are read from the first active
 * `PackagingAddon` row of each kind (ordered by sortOrder, then name) and served as if the
 * product carried them. The ids of these synthetic rows are the directory row ids, which keeps
 * the whole pipeline — storefront picker, live quote, cart line, `OrderItem.optionsSnapshot` —
 * unchanged, because the snapshot has no foreign key and history survives a later rename or
 * deletion of the directory row.
 *
 * Money is never special-cased here: the surcharge of a synthetic row is the directory price
 * (FIXED or TIERED), resolved by `resolvePricedOptions` against the flower line total, exactly
 * like a value an operator used to attach to the product by hand.
 */
import type {
  PackagingAddonDto,
  ProductOptionGroupDto,
  ProductOptionValueDto,
} from '@bouquet-one/contracts';
import type { OptionValueRow } from './product-options.util';

/** The two decoration rows a rose falls back on. Either can be null on an empty directory. */
export type RoseDecorationDefaults = {
  ribbon: PackagingAddonDto | null;
  packaging: PackagingAddonDto | null;
};

/**
 * Id prefix: a directory id alone would collide with nothing, but the prefix keeps a synthetic
 * row recognisable inside `optionsSnapshot` and makes an accidental id clash with a real
 * `ProductOptionGroup` impossible.
 */
const GROUP_ID_PREFIX = 'packaging:';

const DECORATION_GROUP_LABELS: Record<'RIBBON' | 'PACKAGING', string> = {
  RIBBON: 'Лента',
  PACKAGING: 'Упаковка',
};

/** Ribbon first: the buyer sees «Лента» above «Упаковка», mirroring the old per-product order. */
const DECORATION_GROUP_SORT: Record<'RIBBON' | 'PACKAGING', number> = { RIBBON: 0, PACKAGING: 1 };

/** Only these two kinds are a decoration; an «OTHER» directory row (a vase) never is one. */
function decorationKindOf(addon: PackagingAddonDto): 'RIBBON' | 'PACKAGING' | null {
  return addon.kind === 'RIBBON' || addon.kind === 'PACKAGING' ? addon.kind : null;
}

export function pickDecorationDefaults(
  addons: readonly PackagingAddonDto[],
): RoseDecorationDefaults {
  return {
    ribbon: addons.find((addon) => decorationKindOf(addon) === 'RIBBON') ?? null,
    packaging: addons.find((addon) => decorationKindOf(addon) === 'PACKAGING') ?? null,
  };
}

/** Directory money is a decimal string; the price resolver and the DTO want minor units. */
function toMinor(value: string | bigint): bigint {
  return typeof value === 'bigint' ? value : BigInt(value);
}

function decorationValueDto(addon: PackagingAddonDto, groupId: string): ProductOptionValueDto {
  return {
    id: addon.id,
    groupId,
    addonId: addon.id,
    addonKind: addon.kind,
    illustrationUrl: addon.illustrationUrl,
    // Same rule as a product-attached value: a switched-off shade vanishes from new orders while
    // the system «На выбор флориста» stays, and old snapshots keep what was actually sold.
    shades: addon.shades.filter((shade) => shade.active || shade.system),
    name: addon.name,
    // Public DTOs never leak the ERP article — same rule as a product-attached value.
    erpSku: null,
    surchargeMinor: addon.surchargeMinor,
    pricingMode: addon.pricingMode,
    tiers: addon.tiers,
    chargeMode: 'PER_LINE',
    sortOrder: 0,
    active: true,
    variantSurcharges: {},
  };
}

function decorationGroupDto(
  productId: string,
  kind: 'RIBBON' | 'PACKAGING',
  addon: PackagingAddonDto,
): ProductOptionGroupDto {
  const id = `${GROUP_ID_PREFIX}${addon.id}`;
  return {
    id,
    productId,
    name: DECORATION_GROUP_LABELS[kind],
    // SINGLE + required is not a storefront hint: `resolvePricedOptions` refuses two decorations
    // on one line and the picker must show the same rule it will be billed for.
    selection: 'SINGLE',
    required: true,
    sortOrder: DECORATION_GROUP_SORT[kind],
    values: [decorationValueDto(addon, id)],
  };
}

function missingDecorationKinds(
  groups: readonly ProductOptionGroupDto[],
  defaults: RoseDecorationDefaults,
): Array<'RIBBON' | 'PACKAGING'> {
  const has = (kind: 'RIBBON' | 'PACKAGING') =>
    groups.some((group) => group.values.some((value) => value.active && value.addonKind === kind));
  const missing: Array<'RIBBON' | 'PACKAGING'> = [];
  if (!has('RIBBON') && defaults.ribbon) missing.push('RIBBON');
  if (!has('PACKAGING') && defaults.packaging) missing.push('PACKAGING');
  return missing;
}

/**
 * Groups to add to a product DTO, or `null` when there is nothing to add — so a caller can skip
 * cloning a DTO it would not change.
 *
 * Only roses get the default (a boxed bouquet or a vase must not be forced into a ribbon), and a
 * decoration the shop still maintains on the product itself wins, so nothing configured before
 * this change silently changes price or article.
 */
export function directoryDecorationGroups(
  product: { id: string; productKind?: string; optionGroups?: readonly ProductOptionGroupDto[] },
  defaults: RoseDecorationDefaults | null | undefined,
): ProductOptionGroupDto[] | null {
  if (!defaults || product.productKind !== 'STEM') return null;
  const existing = product.optionGroups ?? [];
  const missing = missingDecorationKinds(existing, defaults);
  if (missing.length === 0) return null;
  const addonOf = (kind: 'RIBBON' | 'PACKAGING') =>
    (kind === 'RIBBON' ? defaults.ribbon : defaults.packaging)!;
  return [
    ...existing,
    ...missing.map((kind) => decorationGroupDto(product.id, kind, addonOf(kind))),
  ];
}

/** Directory addon → the shape `resolvePricedOptions` reads for a product-attached value. */
function decorationValueRow(productId: string, addon: PackagingAddonDto): OptionValueRow {
  const groupId = `${GROUP_ID_PREFIX}${addon.id}`;
  const kind = decorationKindOf(addon) ?? 'RIBBON';
  return {
    id: addon.id,
    name: addon.name,
    erpSku: addon.erpSku,
    surchargeMinor: toMinor(addon.surchargeMinor),
    pricingMode: addon.pricingMode,
    tiers: addon.tiers,
    chargeMode: 'PER_LINE',
    active: true,
    addonKind: addon.kind,
    shades: addon.shades.map((shade) => ({
      id: shade.id,
      name: shade.name,
      hex: shade.hex,
      system: shade.system,
      active: shade.active,
      sortOrder: shade.sortOrder,
    })),
    group: {
      id: groupId,
      name: DECORATION_GROUP_LABELS[kind],
      productId,
      selection: 'SINGLE',
      required: true,
    },
    variantPrices: [],
  };
}

/**
 * Same rule as the storefront DTO, for the order/cart pricing path: a rose line must be able to
 * buy the directory decoration even when the product carries no option rows at all.
 *
 * `values` is the flattened list `optionsResolverFromLoaded` builds from `product.optionGroups`,
 * so the rows are appended after it rather than merged into the product.
 */
export function withDirectoryDecorationRows(
  values: OptionValueRow[],
  product: { id: string; productKind?: string },
  defaults: RoseDecorationDefaults | null | undefined,
): OptionValueRow[] {
  if (!defaults || product.productKind !== 'STEM') return values;
  const has = (kind: 'RIBBON' | 'PACKAGING') =>
    values.some((row) => row.active && row.addonKind === kind);
  const extra: OptionValueRow[] = [];
  if (!has('RIBBON') && defaults.ribbon) {
    extra.push(decorationValueRow(product.id, defaults.ribbon));
  }
  if (!has('PACKAGING') && defaults.packaging) {
    extra.push(decorationValueRow(product.id, defaults.packaging));
  }
  return extra.length ? [...values, ...extra] : values;
}
