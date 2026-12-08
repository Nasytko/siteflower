import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  PackagingAddonDto,
  PackagingAddonKind,
  PackagingAddonPricingMode,
  PackagingAddonPriceTierDto,
  PackagingAddonShadeDto,
} from '@bouquet-one/contracts';
import {
  FLORIST_CHOICE_SHADE_NAME,
  isDecorationAddonKind,
  normalizeErpSku,
  normalizeShadeHex,
  PACKAGING_ADDON_KINDS,
  PACKAGING_ADDON_PRICING_MODES,
} from '@bouquet-one/contracts';
import type { Prisma } from '@bouquet-one/database';
import { AuditService } from '../audit/audit.service';
import { hashIp } from '../auth/crypto.util';
import type { ActorContext } from '../common/actor.util';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../database/prisma.service';
import { StorefrontRevalidateService } from '../storefront/storefront-revalidate.service';
import { pickDecorationDefaults, type RoseDecorationDefaults } from './rose-decoration.util';
import {
  erpSkuConflict,
  isErpSkuUniqueViolation,
  syncPackagingAddonErpSkuRegistry,
} from './erp-sku-registry';

const ADDON_INCLUDE = {
  priceTiers: { orderBy: { sortOrder: 'asc' as const } },
  shades: { orderBy: { sortOrder: 'asc' as const } },
} satisfies Prisma.PackagingAddonInclude;

/** Palette cap keeps a bad admin payload from growing one decoration forever. */
const MAX_SHADES = 24;

export type PackagingAddonTierInput = {
  maxBaseMinor?: string | null;
  surchargeMinor: string;
  sortOrder?: number;
};

export type PackagingAddonShadeInput = {
  /** Existing row id, omit/null to create. Ids of rows that are dropped are deleted. */
  id?: string | null;
  name?: string | null;
  /** '#rrggbb'; ignored (forced null) for the system shade. */
  hex?: string | null;
  system?: boolean;
  active?: boolean;
  sortOrder?: number;
};

export type PackagingAddonWriteInput = {
  name?: string;
  kind?: PackagingAddonKind;
  pricingMode?: PackagingAddonPricingMode;
  surchargeMinor?: string;
  tiers?: PackagingAddonTierInput[];
  illustrationUrl?: string | null;
  shades?: PackagingAddonShadeInput[];
  erpSku?: string | null;
  active?: boolean;
  sortOrder?: number;
  expectedVersion?: number;
};

type ShadePlanRow = {
  id: string | null;
  name: string;
  hex: string | null;
  system: boolean;
  active: boolean;
  sortOrder: number;
};

type ShadeExisting = {
  id: string;
  name: string;
  hex: string | null;
  system: boolean;
  active: boolean;
  sortOrder: number;
};

@Injectable()
export class PackagingAddonsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly appConfig: AppConfigService,
    private readonly revalidate: StorefrontRevalidateService,
  ) {}

  private async bumpStorefrontCache(): Promise<void> {
    // The storefront serves this directory straight as the rose decoration, so an edit here
    // changes product cards and quotes without touching a single product row.
    await this.revalidate.ping({
      tags: ['catalog', 'products', 'storefront'],
      paths: ['/', '/catalog/bouquets'],
    });
  }

  async list(options?: { includeInactive?: boolean }): Promise<PackagingAddonDto[]> {
    const rows = await this.prisma.client.packagingAddon.findMany({
      where: options?.includeInactive ? undefined : { active: true },
      include: ADDON_INCLUDE,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map(toDto);
  }

  /**
   * The decoration every rose is sold with: first active ribbon and first active packaging by
   * (sortOrder, name) — the same order the admin list shows. Products are served with these rows
   * as their option groups, so a rose needs no per-product decoration configuration at all.
   */
  async decorationDefaults(): Promise<RoseDecorationDefaults> {
    const rows = await this.prisma.client.packagingAddon.findMany({
      where: { active: true, kind: { in: ['RIBBON', 'PACKAGING'] } },
      include: ADDON_INCLUDE,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return pickDecorationDefaults(rows.map(toDto));
  }

  async get(id: string): Promise<PackagingAddonDto> {
    const row = await this.prisma.client.packagingAddon.findUnique({
      where: { id },
      include: ADDON_INCLUDE,
    });
    if (!row) throw new NotFoundException('Позиция ленты/упаковки не найдена');
    return toDto(row);
  }

  async create(input: PackagingAddonWriteInput, actor: ActorContext): Promise<PackagingAddonDto> {
    const name = input.name?.trim() ?? '';
    if (!name) throw new ConflictException('Укажите название');
    const kind = normalizeKind(input.kind);
    const pricingMode = normalizePricingMode(input.pricingMode, kind);
    const tiers = normalizeTiers(pricingMode, input.tiers);
    const shades = planShades(kind, [], input.shades);
    const surchargeMinor =
      pricingMode === 'TIERED'
        ? tiers[0]
          ? parseNonNegativeMinor(tiers[0].surchargeMinor)
          : 0n
        : parseNonNegativeMinor(input.surchargeMinor ?? '0');
    const erpSku =
      input.erpSku === undefined || input.erpSku === null
        ? null
        : normalizeErpSku(input.erpSku);

    const created = await this.prisma.client
      .$transaction(async (tx) => {
        const row = await tx.packagingAddon.create({
          data: {
            name,
            kind,
            pricingMode,
            surchargeMinor,
            illustrationUrl: normalizeIllustrationUrl(input.illustrationUrl),
            erpSku,
            active: input.active ?? true,
            sortOrder: input.sortOrder ?? 0,
            priceTiers:
              pricingMode === 'TIERED'
                ? {
                    create: tiers.map((tier, index) => ({
                      maxBaseMinor:
                        tier.maxBaseMinor == null ? null : parseNonNegativeMinor(tier.maxBaseMinor),
                      surchargeMinor: parseNonNegativeMinor(tier.surchargeMinor),
                      sortOrder: tier.sortOrder ?? index,
                    })),
                  }
                : undefined,
          },
          include: ADDON_INCLUDE,
        });
        await syncShades(tx, row.id, shades);
        await syncPackagingAddonErpSkuRegistry(tx, row.id, null, erpSku);
        await this.recordAudit(tx, actor, 'PACKAGING_ADDON_CREATED', row.id, {
          name,
          kind,
          pricingMode,
          erpSku,
          shades: shades?.length ?? 0,
        });
        // Re-read so the response carries the palette that was just written.
        return (
          (await tx.packagingAddon.findUnique({ where: { id: row.id }, include: ADDON_INCLUDE })) ??
          row
        );
      })
      .catch((err: unknown) => {
        if (err instanceof ConflictException) throw err;
        if (isErpSkuUniqueViolation(err)) throw erpSkuConflict(erpSku);
        throw err;
      });

    await this.bumpStorefrontCache();
    return toDto(created);
  }

  async update(
    id: string,
    input: PackagingAddonWriteInput,
    actor: ActorContext,
  ): Promise<PackagingAddonDto> {
    const updated = await this.prisma.client
      .$transaction(async (tx) => {
        const existing = await tx.packagingAddon.findUnique({
          where: { id },
          include: ADDON_INCLUDE,
        });
        if (!existing) throw new NotFoundException('Позиция ленты/упаковки не найдена');
        if (
          input.expectedVersion != null &&
          existing.version !== input.expectedVersion
        ) {
          throw new ConflictException('Позиция изменена в другом окне — обновите страницу');
        }

        const name = (input.name ?? existing.name).trim();
        if (!name) throw new ConflictException('Укажите название');
        const kind = normalizeKind(input.kind ?? existing.kind);
        const nextActive = input.active ?? existing.active;
        if (existing.kind === 'RIBBON' && !(kind === 'RIBBON' && nextActive)) {
          await assertLastActiveRibbonStays(
            tx,
            existing.id,
            kind !== 'RIBBON' ? 'перевести в другой тип' : 'отключить',
          );
        }
        const pricingMode = normalizePricingMode(
          input.pricingMode ?? existing.pricingMode,
          kind,
        );
        const shades = planShades(kind, existing.shades, input.shades);
        const tiers =
          input.tiers !== undefined
            ? normalizeTiers(pricingMode, input.tiers)
            : existing.priceTiers.map((tier) => ({
                maxBaseMinor: tier.maxBaseMinor?.toString() ?? null,
                surchargeMinor: tier.surchargeMinor.toString(),
                sortOrder: tier.sortOrder,
              }));
        const surchargeMinor =
          pricingMode === 'TIERED'
            ? tiers[0]
              ? parseNonNegativeMinor(tiers[0].surchargeMinor)
              : 0n
            : parseNonNegativeMinor(
                input.surchargeMinor ?? existing.surchargeMinor.toString(),
              );
        const nextErpSku =
          input.erpSku === undefined
            ? existing.erpSku
            : input.erpSku === null
              ? null
              : normalizeErpSku(input.erpSku);

        await tx.packagingAddonPriceTier.deleteMany({ where: { addonId: id } });
        const row = await tx.packagingAddon.update({
          where: { id },
          data: {
            name,
            kind,
            pricingMode,
            surchargeMinor,
            illustrationUrl:
              input.illustrationUrl === undefined
                ? undefined
                : normalizeIllustrationUrl(input.illustrationUrl),
            erpSku: nextErpSku,
            active: nextActive,
            sortOrder: input.sortOrder ?? existing.sortOrder,
            version: { increment: 1 },
            priceTiers:
              pricingMode === 'TIERED'
                ? {
                    create: tiers.map((tier, index) => ({
                      maxBaseMinor:
                        tier.maxBaseMinor == null ? null : parseNonNegativeMinor(tier.maxBaseMinor),
                      surchargeMinor: parseNonNegativeMinor(tier.surchargeMinor),
                      sortOrder: tier.sortOrder ?? index,
                    })),
                  }
                : undefined,
          },
          include: ADDON_INCLUDE,
        });
        await syncShades(tx, id, shades);

        await syncPackagingAddonErpSkuRegistry(
          tx,
          id,
          existing.erpSku ?? null,
          nextErpSku,
        );

        // Keep linked option copies in sync: name always; FIXED price; TIERED stores 0 fallback.
        await tx.productOptionValue.updateMany({
          where: { addonId: id },
          data: {
            name: row.name,
            surchargeMinor: pricingMode === 'TIERED' ? 0n : row.surchargeMinor,
            erpSku: null,
          },
        });

        await this.recordAudit(tx, actor, 'PACKAGING_ADDON_UPDATED', id, {
          name,
          kind,
          pricingMode,
          erpSku: nextErpSku,
          shades: shades?.length ?? 'unchanged',
        });
        if (!shades) return row;
        return (
          (await tx.packagingAddon.findUnique({ where: { id }, include: ADDON_INCLUDE })) ?? row
        );
      })
      .catch((err: unknown) => {
        if (err instanceof ConflictException || err instanceof NotFoundException) throw err;
        if (isErpSkuUniqueViolation(err)) throw erpSkuConflict();
        throw err;
      });

    await this.bumpStorefrontCache();
    return toDto(updated);
  }

  async remove(id: string, actor: ActorContext): Promise<void> {
    await this.prisma.client.$transaction(async (tx) => {
      const existing = await tx.packagingAddon.findUnique({
        where: { id },
        include: { _count: { select: { optionValues: true } } },
      });
      if (!existing) throw new NotFoundException('Позиция ленты/упаковки не найдена');
      if (existing._count.optionValues > 0) {
        throw new ConflictException(
          'Позиция всё ещё привязана к товарам. Отметьте «Не показывать покупателю» — старые ' +
            'карточки останутся с ней, а новые розы возьмут другую.',
        );
      }
      if (existing.kind === 'RIBBON' && existing.active) {
        await assertLastActiveRibbonStays(tx, id, 'удалить');
      }
      await syncPackagingAddonErpSkuRegistry(tx, id, existing.erpSku ?? null, null);
      await tx.packagingAddon.delete({ where: { id } });
      await this.recordAudit(tx, actor, 'PACKAGING_ADDON_DELETED', id, { name: existing.name });
    });
    await this.bumpStorefrontCache();
  }

  /** Resolve option-value write rows against the packaging directory. */
  async resolveOptionValuesForSave(
    tx: Prisma.TransactionClient,
    values: Array<{
      name: string;
      addonId?: string | null;
      erpSku?: string | null;
      surchargeMinor: bigint;
      chargeMode: 'PER_LINE' | 'PER_UNIT';
      sortOrder: number;
      active: boolean;
      variantSurcharges: Array<{ variantId: string; surchargeMinor: bigint }>;
    }>,
  ): Promise<
    Array<{
      name: string;
      addonId: string | null;
      erpSku: string | null;
      surchargeMinor: bigint;
      chargeMode: 'PER_LINE' | 'PER_UNIT';
      sortOrder: number;
      active: boolean;
      variantSurcharges: Array<{ variantId: string; surchargeMinor: bigint }>;
    }>
  > {
    const addonIds = [
      ...new Set(
        values
          .map((value) => value.addonId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ),
    ];
    const addons =
      addonIds.length === 0
        ? []
        : await tx.packagingAddon.findMany({
            where: { id: { in: addonIds } },
            include: ADDON_INCLUDE,
          });
    const byId = new Map(addons.map((row) => [row.id, row]));

    return values.map((value) => {
      if (!value.addonId) {
        return {
          ...value,
          addonId: null,
          erpSku: value.erpSku ?? null,
        };
      }
      const addon = byId.get(value.addonId);
      if (!addon) {
        throw new ConflictException('Выбранная лента/упаковка не найдена в справочнике');
      }
      return {
        ...value,
        addonId: addon.id,
        name: addon.name,
        surchargeMinor:
          addon.pricingMode === 'TIERED'
            ? 0n
            : addon.surchargeMinor < 0n
              ? 0n
              : addon.surchargeMinor,
        erpSku: null,
      };
    });
  }

  private recordAudit(
    tx: Prisma.TransactionClient,
    actor: ActorContext,
    action: 'PACKAGING_ADDON_CREATED' | 'PACKAGING_ADDON_UPDATED' | 'PACKAGING_ADDON_DELETED',
    entityId: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    return this.audit.record(
      {
        actorAdminUserId: actor.actorId,
        action,
        entityType: 'PackagingAddon',
        entityId,
        metadata,
        requestId: actor.requestId,
        ipHash: hashIp(actor.ip, this.appConfig.sessionHmacSecret),
        userAgent: actor.userAgent,
      },
      tx,
    );
  }
}

function toDto(row: {
  id: string;
  name: string;
  kind: PackagingAddonKind;
  pricingMode: PackagingAddonPricingMode;
  surchargeMinor: bigint;
  erpSku: string | null;
  active: boolean;
  sortOrder: number;
  version: number;
  illustrationUrl?: string | null;
  createdAt: Date;
  updatedAt: Date;
  priceTiers?: Array<{
    id: string;
    maxBaseMinor: bigint | null;
    surchargeMinor: bigint;
    sortOrder: number;
  }>;
  shades?: ShadeExisting[];
}): PackagingAddonDto {
  const tiers: PackagingAddonPriceTierDto[] = (row.priceTiers ?? []).map((tier) => ({
    id: tier.id,
    maxBaseMinor: tier.maxBaseMinor?.toString() ?? null,
    surchargeMinor: tier.surchargeMinor.toString(),
    sortOrder: tier.sortOrder,
  }));
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    pricingMode: row.pricingMode,
    surchargeMinor: row.surchargeMinor.toString(),
    tiers,
    erpSku: row.erpSku ?? null,
    active: row.active,
    sortOrder: row.sortOrder,
    version: row.version,
    illustrationUrl: row.illustrationUrl ?? null,
    shades: (row.shades ?? [])
      .map(
        (shade): PackagingAddonShadeDto => ({
          id: shade.id,
          name: shade.name,
          hex: normalizeShadeHex(shade.hex),
          system: shade.system,
          active: shade.active,
          sortOrder: shade.sortOrder,
        }),
      )
      .sort((a, b) => (a.system !== b.system ? (a.system ? -1 : 1) : a.sortOrder - b.sortOrder)),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Storefront illustration override. Raster only: the media upload gate refuses SVG, and the
 * bundled fallbacks ship as static assets — an admin-supplied URL still has to be a path or an
 * http(s) origin, never a `javascript:` payload.
 */
function normalizeIllustrationUrl(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 1000) {
    throw new ConflictException('Ссылка на иллюстрацию длиннее 1000 символов');
  }
  if (!/^\/[^/\\]/.test(trimmed) && !/^https?:\/\/\S+$/i.test(trimmed)) {
    throw new ConflictException('Иллюстрация: путь должен начинаться с «/» или http(s)://');
  }
  return trimmed;
}

/**
 * A rose is always sold decorated, and since the decoration is taken from this directory alone,
 * the shop must never end up without an active ribbon. Removing the last one — by deactivating,
 * re-typing or deleting it — would silently sell every rose bare, so it is refused here instead of
 * in the storefront.
 */
async function assertLastActiveRibbonStays(
  tx: Prisma.TransactionClient,
  ribbonId: string,
  action: string,
): Promise<void> {
  const replacements = await tx.packagingAddon.count({
    where: { kind: 'RIBBON', active: true, id: { not: ribbonId } },
  });
  if (replacements > 0) return;
  throw new ConflictException(
    `Лента обязательна для роз: последнюю активную ленту нельзя ${action}. ` +
      'Сначала заведите и включите другую.',
  );
}

function normalizeKind(kind: string | null | undefined): PackagingAddonKind {
  if (kind && (PACKAGING_ADDON_KINDS as readonly string[]).includes(kind)) {
    return kind as PackagingAddonKind;
  }
  return 'OTHER';
}

function normalizePricingMode(
  mode: string | null | undefined,
  kind: PackagingAddonKind,
): PackagingAddonPricingMode {
  if (kind === 'RIBBON') return 'FIXED';
  if (mode && (PACKAGING_ADDON_PRICING_MODES as readonly string[]).includes(mode)) {
    return mode as PackagingAddonPricingMode;
  }
  return 'FIXED';
}

function floristChoiceShade(sortOrder: number): ShadePlanRow {
  return {
    id: null,
    name: FLORIST_CHOICE_SHADE_NAME,
    hex: null,
    system: true,
    active: true,
    sortOrder,
  };
}

function toPlanRow(shade: ShadeExisting): ShadePlanRow {
  return {
    id: shade.id,
    name: shade.name,
    hex: shade.hex,
    system: shade.system,
    active: shade.active,
    sortOrder: shade.sortOrder,
  };
}

/**
 * Palette rules (§ 9): a decoration type always keeps the system «На выбор флориста» shade,
 * which cannot be deactivated or deleted and never carries a hex; every other shade needs a
 * valid `#rrggbb` (a bad one is refused instead of silently rendering a black swatch).
 * Returns null when the palette must stay untouched (PATCH without `shades`).
 */
function planShades(
  kind: PackagingAddonKind,
  existing: ShadeExisting[] | undefined,
  input: PackagingAddonShadeInput[] | undefined,
): ShadePlanRow[] | null {
  const decoration = isDecorationAddonKind(kind);
  const current = existing ?? [];
  if (!input) {
    // A decoration that gained its palette after orders existed still needs the default.
    if (!decoration || current.some((shade) => shade.system)) return null;
    return [...current.map(toPlanRow), floristChoiceShade(current.length)];
  }
  if (input.length > MAX_SHADES) {
    throw new ConflictException(`Не больше ${MAX_SHADES} оттенков`);
  }
  const knownIds = new Set(current.map((shade) => shade.id));
  const rows: ShadePlanRow[] = [];
  const seenNames = new Set<string>();
  input.forEach((shade, index) => {
    const name = (shade.name ?? '').trim();
    if (!name) throw new ConflictException('Укажите название оттенка');
    if (name.length > 60) throw new ConflictException('Название оттенка длиннее 60 символов');
    const key = name.toLocaleLowerCase('ru-RU');
    if (seenNames.has(key)) {
      throw new ConflictException(`Оттенок «${name}» указан дважды`);
    }
    seenNames.add(key);
    const system = shade.system === true;
    if (system) {
      rows.push({
        id: shade.id && knownIds.has(shade.id) ? shade.id : null,
        name,
        hex: null,
        system: true,
        // The default is always offered — hiding it would break carts that rely on it.
        active: true,
        sortOrder: shade.sortOrder ?? index,
      });
      return;
    }
    const hex = normalizeShadeHex(shade.hex ?? null);
    if (!hex) {
      throw new ConflictException(`Оттенок «${name}»: нужен цвет в формате #rrggbb`);
    }
    rows.push({
      id: shade.id && knownIds.has(shade.id) ? shade.id : null,
      name,
      hex,
      system: false,
      active: shade.active !== false,
      sortOrder: shade.sortOrder ?? index,
    });
  });
  const systemCount = rows.filter((row) => row.system).length;
  if (systemCount > 1) {
    throw new ConflictException('Оттенок «На выбор флориста» может быть только один');
  }
  if (decoration && systemCount === 0) {
    // Negative order keeps «На выбор флориста» first in the admin list and on the storefront.
    rows.unshift(floristChoiceShade(-1));
  }
  return rows;
}

/** Applies a palette plan: rows that vanish are deleted, ids are kept for stable storefront carts. */
async function syncShades(
  tx: Prisma.TransactionClient,
  addonId: string,
  plan: ShadePlanRow[] | null,
): Promise<void> {
  if (!plan) return;
  const keepIds = plan.map((row) => row.id).filter((id): id is string => id !== null);
  await tx.packagingAddonShade.deleteMany({
    where: { addonId, ...(keepIds.length ? { id: { notIn: keepIds } } : {}) },
  });
  for (const [index, row] of plan.entries()) {
    const data = {
      name: row.name,
      hex: row.hex,
      system: row.system,
      active: row.active,
      sortOrder: row.sortOrder ?? index,
    };
    if (row.id) {
      await tx.packagingAddonShade.update({ where: { id: row.id }, data });
    } else {
      await tx.packagingAddonShade.create({ data: { ...data, addonId } });
    }
  }
}

function normalizeTiers(
  pricingMode: PackagingAddonPricingMode,
  tiers: PackagingAddonTierInput[] | undefined,
): PackagingAddonTierInput[] {  if (pricingMode !== 'TIERED') return [];
  const cleaned = (tiers ?? [])
    .map((tier, index) => ({
      maxBaseMinor:
        tier.maxBaseMinor === undefined || tier.maxBaseMinor === null || tier.maxBaseMinor === ''
          ? null
          : tier.maxBaseMinor,
      surchargeMinor: tier.surchargeMinor,
      sortOrder: tier.sortOrder ?? index,
    }))
    .filter((tier) => /^\d{1,15}$/.test(tier.surchargeMinor));
  if (cleaned.length === 0) {
    throw new ConflictException('Для шкалы добавьте хотя бы одну ступень цены');
  }
  const openCount = cleaned.filter((tier) => tier.maxBaseMinor == null).length;
  if (openCount > 1) {
    throw new ConflictException('Только одна ступень может быть «свыше» без потолка');
  }
  return cleaned;
}

function parseNonNegativeMinor(raw: string): bigint {
  const value = BigInt(raw);
  return value < 0n ? 0n : value;
}
