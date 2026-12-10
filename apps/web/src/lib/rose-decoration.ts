import type {
  PackagingAddonKind,
  PackagingAddonShadeDto,
  ProductOptionGroupDto,
  ProductOptionValueDto,
} from '@bouquet-one/contracts';
import { isDecorationAddonKind } from '@bouquet-one/contracts';
import { resolveOptionSurchargeMinor } from './product-options';

/**
 * Single source of truth for the rose decoration choice on the storefront.
 *
 * Used by the catalog quick-add dialog, the product page block and the cart editor, so the
 * three surfaces cannot drift in price or in what "selected" means. Money still comes from the
 * existing option machinery (`resolveOptionSurchargeMinor` → TIERED/variant overrides) — this
 * module never invents a second calculator, and the server re-prices everything at checkout.
 */

export type RoseDecorKind = 'ribbon' | 'wrap';

/** Same labels the decoration directory uses (PACKAGING_ADDON_KIND_LABELS). */
export const ROSE_DECOR_LABELS: Record<RoseDecorKind, string> = {
  ribbon: 'Лента',
  wrap: 'Упаковка',
};

/** § 10 — one compact line for the cart / order summary. */
export const ROSE_DECOR_SUMMARY: Record<RoseDecorKind, string> = {
  ribbon: 'лента',
  wrap: 'упаковка',
};

export type RoseDecorOption = {
  kind: RoseDecorKind;
  group: ProductOptionGroupDto;
  value: ProductOptionValueDto;
  /** Offered palette: active rows plus the system shade, florist-choice first. */
  shades: PackagingAddonShadeDto[];
};

export type RoseDecorChoice = {
  kind: RoseDecorKind;
  option: RoseDecorOption;
  shade: PackagingAddonShadeDto | null;
};

/**
 * Legacy free-text option values have no directory link, so the kind cannot be read from the
 * addon. Name matching keeps those products working; anything linked to the catalog is decided
 * by `addonKind` and never by its name, so renaming an addon cannot swap the two cards.
 */
const LEGACY_RIBBON_RE = /лент/i;
const LEGACY_WRAP_RE = /упаков|плен|плён|крафт|бумаг|фетр|корейск|сетк|wrap/i;

function addonKindToDecorKind(kind: PackagingAddonKind | null | undefined): RoseDecorKind | null {
  if (!isDecorationAddonKind(kind)) return null;
  return kind === 'RIBBON' ? 'ribbon' : 'wrap';
}

export function decorKindOfValue(
  group: ProductOptionGroupDto,
  value: ProductOptionValueDto,
): RoseDecorKind | null {
  const fromAddon = addonKindToDecorKind(value.addonKind);
  if (fromAddon) return fromAddon;
  if (LEGACY_RIBBON_RE.test(value.name) || LEGACY_RIBBON_RE.test(group.name)) return 'ribbon';
  if (LEGACY_WRAP_RE.test(value.name) || LEGACY_WRAP_RE.test(group.name)) return 'wrap';
  return null;
}

/** Cheapest option value per kind — a product may carry several ribbons (§ 6 wants two cards). */
export function roseDecorOptions(
  groups: ProductOptionGroupDto[],
  variantId: string | undefined,
  baseLineMinor: bigint = 0n,
): Partial<Record<RoseDecorKind, RoseDecorOption>> {
  const picked: Partial<Record<RoseDecorKind, RoseDecorOption>> = {};
  for (const group of groups) {
    for (const value of group.values) {
      if (!value.active) continue;
      const kind = decorKindOfValue(group, value);
      if (!kind) continue;
      const surcharge = resolveOptionSurchargeMinor(value, variantId, baseLineMinor);
      const current = picked[kind];
      if (current) {
        const currentSurcharge = resolveOptionSurchargeMinor(
          current.value,
          variantId,
          baseLineMinor,
        );
        if (surcharge >= currentSurcharge) continue;
      }
      picked[kind] = {
        kind,
        group,
        value,
        shades: offerableShades(value.shades),
      };
    }
  }
  return picked;
}

/** Inactive shades disappear from new orders; the system shade is always offered (§ 9). */
export function offerableShades(
  shades: PackagingAddonShadeDto[] | undefined,
): PackagingAddonShadeDto[] {
  return (shades ?? [])
    .filter((shade) => shade.active || shade.system)
    .slice()
    .sort((a, b) => {
      if (a.system !== b.system) return a.system ? -1 : 1;
      return a.sortOrder - b.sortOrder;
    });
}

export function defaultShade(option: RoseDecorOption): PackagingAddonShadeDto | null {
  return option.shades[0] ?? null;
}

/** Ribbon is the mandatory minimum (§ 2); packaging only when the ribbon is absent. */
export function pickDefaultDecor(
  options: Partial<Record<RoseDecorKind, RoseDecorOption>>,
): RoseDecorChoice | null {
  const option = options.ribbon ?? options.wrap;
  if (!option) return null;
  return { kind: option.kind, option, shade: defaultShade(option) };
}

export type RoseDecorQuote = {
  /** unit × qty, flowers only. */
  flowersMinor: bigint;
  /** Decoration surcharge, charged once for the whole composition. */
  decorMinor: bigint;
  totalMinor: bigint;
};

export function quoteRoseDecor(input: {
  unitMinor: bigint;
  qty: number;
  choice: RoseDecorChoice | null;
  variantId: string | undefined;
}): RoseDecorQuote {
  const qty = Math.max(1, Math.trunc(input.qty) || 1);
  const flowersMinor = input.unitMinor * BigInt(qty);
  if (!input.choice) {
    return { flowersMinor, decorMinor: 0n, totalMinor: flowersMinor };
  }
  const decorMinor = resolveOptionSurchargeMinor(
    input.choice.option.value,
    input.variantId,
    flowersMinor,
  );
  const charged = decorMinor < 0n ? 0n : decorMinor;
  return { flowersMinor, decorMinor: charged, totalMinor: flowersMinor + charged };
}

/** Payload for the cart line / checkout — ids only, never names or prices. */
export function decorShadeParam(
  choice: RoseDecorChoice | null,
): { valueId: string; shadeId: string } | null {
  const shadeId = choice?.shade?.id;
  if (!choice || !shadeId) return null;
  return { valueId: choice.option.value.id, shadeId };
}

/** Selected decoration as an option id, so the existing pricing path charges it once. */
export function decorValueId(choice: RoseDecorChoice | null): string | null {
  return choice?.option.value.id ?? null;
}

/**
 * Writes one decoration into the group selection: the chosen value in its own group, every other
 * decoration value removed (§ 3 — two kinds can never be selected or paid for at once). Ribbon
 * groups and packaging groups may be separate, so clearing has to cross group boundaries.
 */
export function selectDecorOption(
  selectedByGroup: Record<string, string[]>,
  options: RoseDecorOption[],
  target: RoseDecorOption,
): Record<string, string[]> {
  const decorValueIds = new Set(options.map((option) => option.value.id));
  const next: Record<string, string[]> = { ...selectedByGroup };
  for (const option of options) {
    const current = next[option.group.id] ?? [];
    const kept = current.filter(
      (id) =>
        !decorValueIds.has(id) || (option.group.id === target.group.id && id === target.value.id),
    );
    if (option.group.id === target.group.id && !kept.includes(target.value.id)) {
      kept.push(target.value.id);
    }
    if (kept.length !== current.length || kept.some((id, index) => id !== current[index])) {
      next[option.group.id] = kept;
    }
  }
  return next;
}

/**
 * Guarantees the rose composition has a decoration before it is priced: a selection that carries
 * no decoration value gets the mandatory ribbon (or packaging when a product has no ribbon row).
 */
export function withDefaultDecor(
  selectedByGroup: Record<string, string[]>,
  options: RoseDecorOption[],
): Record<string, string[]> {
  if (options.length === 0) return selectedByGroup;
  const fallback = options.find((option) => option.kind === 'ribbon') ?? options[0]!;
  return selectDecorOption(
    selectedByGroup,
    options,
    activeDecorOption(selectedByGroup, options) ?? fallback,
  );
}

function activeDecorOption(
  selectedByGroup: Record<string, string[]>,
  options: RoseDecorOption[],
): RoseDecorOption | null {
  const picked = new Set(Object.values(selectedByGroup).flat());
  // Ribbon wins when a stale payload somehow carries both kinds.
  for (const kind of ['ribbon', 'wrap'] as const) {
    const match = options.find((option) => option.kind === kind && picked.has(option.value.id));
    if (match) return match;
  }
  return null;
}

/** Resolves the visible choice (kind + shade) from the group selection. */
export function decorChoiceFrom(
  selectedByGroup: Record<string, string[]>,
  options: RoseDecorOption[],
  shadeId: string | null,
): RoseDecorChoice | null {
  const option = activeDecorOption(selectedByGroup, options);
  if (!option) return null;
  const shade =
    (shadeId != null ? option.shades.find((row) => row.id === shadeId) : undefined) ??
    defaultShade(option);
  return { kind: option.kind, option, shade };
}

export function floristChoiceShade(
  shades: PackagingAddonShadeDto[] | undefined,
): PackagingAddonShadeDto | null {
  return (shades ?? []).find((shade) => shade.system) ?? null;
}

export function shadeLabel(choice: RoseDecorChoice | null): string | null {
  const shade = choice?.shade;
  if (!shade) return null;
  return shade.system ? 'на выбор флориста' : shade.name.toLowerCase();
}

/** «7 веток + лента» / «7 веток + упаковка» (§ 8 footer). */
export function decorFooterSummary(qty: number, choice: RoseDecorChoice | null): string {
  const stems = `${qty} ${pluralStems(qty)}`;
  if (!choice) return stems;
  return `${stems} + ${ROSE_DECOR_SUMMARY[choice.kind]}`;
}

function pluralStems(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'ветка';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'ветки';
  return 'веток';
}

/** Merge key part for a line's decoration shade (different shade must stay a different line). */
export function decorShadeKey(
  shade: { valueId: string; shadeId: string } | null | undefined,
): string {
  return shade ? `${shade.valueId}#${shade.shadeId}` : '';
}

/**
 * Labels cached on the cart line so the cart can render § 10 without re-fetching the catalogue.
 * The florist-choice shade deliberately has no hex — the wheel is drawn from the CSS, not a colour.
 */
export function decorDisplayLabels(
  choice: RoseDecorChoice | null,
  decorMinor?: bigint,
): {
  decorName?: string;
  shadeName?: string;
  shadeHex?: string | null;
  decorTotalMinor?: string;
} {
  if (!choice) return {};
  return {
    decorName: ROSE_DECOR_LABELS[choice.kind],
    shadeName: choice.shade?.name,
    // The florist-choice shade has no colour to show, so the swatch falls back to the wheel.
    shadeHex: choice.shade?.system ? null : (choice.shade?.hex ?? null),
    decorTotalMinor: decorMinor != null && decorMinor > 0n ? decorMinor.toString() : undefined,
  };
}

/** Rebuilds the visible choice of a stored cart line from the product's current catalogue. */
export function decorChoiceFromLine(
  line: {
    variantId: string;
    optionValueIds?: readonly string[];
    decorShade?: { valueId: string; shadeId: string } | null;
  },
  groups: ProductOptionGroupDto[],
  baseLineMinor: bigint = 0n,
): RoseDecorChoice | null {
  const byKind = roseDecorOptions(groups, line.variantId, baseLineMinor);
  const options = [byKind.ribbon, byKind.wrap].filter((row): row is RoseDecorOption => row != null);
  if (options.length === 0) return null;
  const chosen =
    options.find((option) => option.value.id === line.decorShade?.valueId) ??
    options.find((option) => (line.optionValueIds ?? []).includes(option.value.id)) ??
    byKind.ribbon ??
    null;
  if (!chosen) return null;
  const shade =
    chosen.shades.find((row) => row.id === line.decorShade?.shadeId) ?? defaultShade(chosen);
  return { kind: chosen.kind, option: chosen, shade };
}

/** Every decoration value a product offers, across both decoration groups. */
export function decorValueIds(groups: ProductOptionGroupDto[]): Set<string> {
  const ids = new Set<string>();
  for (const group of groups) {
    for (const value of group.values) {
      if (decorKindOfValue(group, value)) ids.add(value.id);
    }
  }
  return ids;
}

/**
 * § 3 — a line carries one decoration, so every decoration value the catalogue knows about is
 * dropped from the stored ids except the one being kept. A cart written before the shelf stopped
 * auto-filling the second decoration group carries both, and the order API refuses that line at
 * checkout («Оформление можно выбрать только одно»), so the line must not leave the cart that way.
 */
export function singleDecorOptionIds(
  optionValueIds: readonly string[],
  groups: ProductOptionGroupDto[],
  keepValueId: string,
): string[] {
  const decor = decorValueIds(groups);
  const rest = optionValueIds.filter((id) => !decor.has(id));
  return [...new Set([...rest, keepValueId])];
}
