/**
 * Resolve selected product option values to priced selections for cart/order.
 *
 * This is the only place a decoration shade becomes commercial truth: the client sends two
 * opaque ids, and the name / HEX / price are re-read from the rows loaded from the database.
 */
import type {
  PackagingAddonKind,
  PackagingAddonPricingMode,
  PackagingAddonPriceTierDto,
  PricedOptionSelection,
  ProductKind,
  ProductOptionChargeMode,
} from '@bouquet-one/contracts';
import { isDecorationAddonKind, resolvePackagingAddonSurchargeMinor } from '@bouquet-one/contracts';

/** One palette entry of a decoration addon (PackagingAddonShade projection). */
export type DecorationShadeRow = {
  id: string;
  name: string;
  /** null for the system «На выбор флориста» shade. */
  hex: string | null;
  system: boolean;
  active: boolean;
  sortOrder: number;
};

export type OptionValueRow = {
  id: string;
  name: string;
  erpSku?: string | null;
  surchargeMinor: bigint;
  pricingMode: PackagingAddonPricingMode;
  tiers: PackagingAddonPriceTierDto[];
  chargeMode: ProductOptionChargeMode;
  active: boolean;
  /**
   * Kind of the linked packaging addon. Drives the Лента/Упаковка rules — never the name, so
   * renaming an addon in admin cannot silently turn a ribbon into packaging (or vice versa).
   */
  addonKind?: PackagingAddonKind | null;
  /** Shade palette of that addon. Empty/undefined for non-decoration add-ons (vase, card). */
  shades?: DecorationShadeRow[];
  group: {
    id: string;
    name: string;
    productId: string;
    selection: 'SINGLE' | 'MULTI';
    required: boolean;
  };
  variantPrices: Array<{ variantId: string; surchargeMinor: bigint }>;
};

export type ResolveOptionsResult =
  | { ok: true; selections: PricedOptionSelection[] }
  | { ok: false; message: string };

/** Shade order as the buyer sees it: florist-choice first, then admin sortOrder. */
function offerableShades(row: OptionValueRow): DecorationShadeRow[] {
  return (row.shades ?? [])
    .filter((shade) => shade.active || shade.system)
    .slice()
    .sort((a, b) => {
      if (a.system !== b.system) return a.system ? -1 : 1;
      return a.sortOrder - b.sortOrder;
    });
}

function applyShade(selection: PricedOptionSelection, shade: DecorationShadeRow): void {
  selection.shadeId = shade.id;
  selection.shadeName = shade.name;
  selection.shadeHex = shade.hex;
}

/** Line price of one option value: TIERED scales with the flower total, else variant override. */
function surchargeOf(row: OptionValueRow, baseLineMinor: bigint, variantId: string): bigint {
  if (row.pricingMode === 'TIERED') {
    return resolvePackagingAddonSurchargeMinor(
      {
        pricingMode: 'TIERED',
        surchargeMinor: row.surchargeMinor,
        tiers: row.tiers,
      },
      baseLineMinor,
    );
  }
  const override = row.variantPrices.find((v) => v.variantId === variantId);
  return override?.surchargeMinor ?? row.surchargeMinor;
}

function buildSelection(
  row: OptionValueRow,
  baseLineMinor: bigint,
  variantId: string,
): PricedOptionSelection {
  const surcharge = surchargeOf(row, baseLineMinor, variantId);
  return {
    groupId: row.group.id,
    groupName: row.group.name,
    valueId: row.id,
    valueName: row.name,
    surchargeMinor: surcharge < 0n ? 0n : surcharge,
    chargeMode: row.chargeMode,
    erpSku: row.erpSku ?? null,
  };
}

/**
 * The decoration a STEM line gets when it carries none: the ribbon (§ 2 makes it mandatory),
 * falling back to packaging only when the catalogue has no ribbon row at all.
 */
function defaultDecoration(
  decorationRows: Map<string, OptionValueRow>,
): OptionValueRow | null {
  const rows = [...decorationRows.values()];
  return rows.find((row) => row.addonKind === 'RIBBON') ?? rows[0] ?? null;
}

/**
 * Validate optionValueIds against loaded rows for a product+variant.
 * Enforces required groups, SINGLE selection cardinality and the rose decoration rules:
 * exactly one decoration (Лента or Упаковка), never both, and for roses (STEM) never neither
 * when the catalogue offers one. `baseLineMinor` = effective unit × qty (flowers/stems only).
 *
 * A rose product with no decoration value configured at all is still sellable — refusing it
 * would turn a catalogue gap into lost orders; the admin editor is where that gap is surfaced.
 */
export function resolvePricedOptions(input: {
  productId: string;
  variantId: string;
  optionValueIds: string[] | undefined;
  values: OptionValueRow[];
  /** Flower/stem line total after promo, before options. */
  baseLineMinor?: bigint;
  /** Line product kind — only STEM lines must carry a decoration. */
  productKind?: ProductKind;
  /** Shade chosen for the decoration value; re-validated, never taken as truth. */
  decorShade?: { valueId: string; shadeId: string } | null;
}): ResolveOptionsResult {
  const requested = [...new Set((input.optionValueIds ?? []).filter(Boolean))];
  const byId = new Map(input.values.map((row) => [row.id, row]));
  const baseLineMinor = input.baseLineMinor ?? 0n;

  const selections: PricedOptionSelection[] = [];
  const selectedByGroup = new Map<string, string[]>();

  for (const id of requested) {
    const row = byId.get(id);
    if (!row || !row.active) {
      return { ok: false, message: 'Выбрана недоступная опция товара' };
    }
    if (row.group.productId !== input.productId) {
      return { ok: false, message: 'Опция не принадлежит этому товару' };
    }
    selections.push(buildSelection(row, baseLineMinor, input.variantId));
    const list = selectedByGroup.get(row.group.id) ?? [];
    list.push(row.id);
    selectedByGroup.set(row.group.id, list);
  }

  // Decoration constraints run before the group checks: a mandatory ribbon that the server has
  // to add must also count as an answered (required) group, or the line could never validate.
  // Ribbon and packaging must never stack (§ 2 — paying for a ribbon twice is possible when two
  // groups each hold a decoration value).
  const decorationRows = new Map<string, OptionValueRow>();
  for (const row of input.values) {
    if (row.active && isDecorationAddonKind(row.addonKind)) {
      decorationRows.set(row.id, row);
    }
  }
  const chosen = selections.filter((selection) => decorationRows.has(selection.valueId));
  if (chosen.length > 1) {
    return { ok: false, message: 'Оформление можно выбрать только одно' };
  }
  if (chosen.length === 0 && input.productKind === 'STEM' && decorationRows.size > 0) {
    const fallback = defaultDecoration(decorationRows);
    if (fallback) {
      const selection = buildSelection(fallback, baseLineMinor, input.variantId);
      const palette = offerableShades(fallback);
      if (palette.length > 0) applyShade(selection, palette[0]!);
      selections.push(selection);
      const list = selectedByGroup.get(fallback.group.id) ?? [];
      list.push(fallback.id);
      selectedByGroup.set(fallback.group.id, list);
      chosen.push(selection);
    }
  }

  const decoration = chosen[0];
  if (decoration) {
    const row = decorationRows.get(decoration.valueId)!;
    const palette = offerableShades(row);
    const shade = input.decorShade;
    if (shade) {
      if (shade.valueId !== decoration.valueId) {
        return { ok: false, message: 'Оттенок выбран для другого варианта оформления' };
      }
      if (palette.length === 0) {
        return { ok: false, message: 'Это оформление не предполагает выбор оттенка' };
      }
      const hit = palette.find((entry) => entry.id === shade.shadeId);
      if (!hit) {
        return { ok: false, message: 'Выбранный оттенок недоступен — выберите другой' };
      }
      applyShade(decoration, hit);
    } else if (palette.length > 0) {
      // Carts saved before this feature (and any client that omits the shade) get the
      // florist-choice default instead of a rejected checkout.
      applyShade(decoration, palette[0]!);
    }
  }

  // Group constraints from all known groups on the product
  const groups = new Map<string, OptionValueRow['group']>();
  for (const row of input.values) {
    groups.set(row.group.id, row.group);
  }
  for (const group of groups.values()) {
    const picked = selectedByGroup.get(group.id) ?? [];
    if (group.required && picked.length === 0) {
      // Ribbon and packaging are two answers to one mandatory question (§ 2), so a decoration
      // group is satisfied as soon as the composition carries any decoration at all.
      if (decorationBelongsTo(group.id, decorationRows) && chosen.length > 0) continue;
      return { ok: false, message: `Выберите опцию «${group.name}»` };
    }
    if (group.selection === 'SINGLE' && picked.length > 1) {
      return { ok: false, message: `Для «${group.name}» можно выбрать только одно значение` };
    }
  }

  return { ok: true, selections };
}

function decorationBelongsTo(groupId: string, decorationRows: Map<string, OptionValueRow>): boolean {
  for (const row of decorationRows.values()) {
    if (row.group.id === groupId) return true;
  }
  return false;
}
