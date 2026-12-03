import { Injectable, NotFoundException } from '@nestjs/common';
import {
  defaultFilterKeysForPreset,
  HEIGHT_BANDS,
  heightBandWhere,
  isCatalogFilterKey,
  listingKindToFilterPreset,
  type CatalogCategoryFilterPublicDto,
  type CatalogFilterKey,
  type CatalogFilterOptionDto,
  type CatalogFilterType,
} from '@bouquet-one/contracts';
import { PrismaService } from '../database/prisma.service';
import { CatalogCategoriesService } from './catalog-categories.service';
import { effectivelyPublishedWhere } from './products.repository';

type DefinitionRow = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  filterType: CatalogFilterType;
  sourceKey: string;
  supported: boolean;
  defaultEnabled: boolean;
  defaultSortOrder: number;
};

/** Only filters with correct storefront PLP wiring are exposed publicly. */
const PUBLIC_RUNTIME_FILTER_KEYS = new Set<CatalogFilterKey>([
  'price',
  'promo',
  'flower_type',
  'variety',
  'origin',
  'stem_height',
  'occasion',
  'recipient',
  'composition_kind',
]);

@Injectable()
export class CatalogFiltersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly categories: CatalogCategoriesService,
  ) {}

  /**
   * Enabled Filter Pool keys for a visible category (no contextual options).
   * Used to gate listing query params before Prisma.
   */
  async getEnabledPublicFilterKeys(slug: string): Promise<CatalogFilterKey[]> {
    const configured = await this.loadEnabledPublicFilterRows(slug);
    const keys: CatalogFilterKey[] = [];
    for (const row of configured) {
      if (!row.definition.supported) continue;
      if (!isCatalogFilterKey(row.definition.key)) continue;
      if (!PUBLIC_RUNTIME_FILTER_KEYS.has(row.definition.key)) continue;
      keys.push(row.definition.key);
    }
    return keys;
  }

  /**
   * Public storefront filter strip for a category.
   * Empty facet options are omitted (price/promo always kept when enabled).
   */
  async getPublicCategoryFilters(slug: string): Promise<CatalogCategoryFilterPublicDto[]> {
    const category = await this.prisma.client.catalogCategory.findFirst({
      where: { slug, visibility: 'VISIBLE' },
    });
    if (!category) throw new NotFoundException('Категория не найдена');

    const configured = await this.loadEnabledPublicFilterRows(slug);
    const categoryIds = await this.categories.expandCategoryIds(category.id, {
      visibleOnly: true,
    });
    const now = new Date();

    const out: CatalogCategoryFilterPublicDto[] = [];
    for (const row of configured) {
      if (!row.definition.supported) continue;
      if (!isCatalogFilterKey(row.definition.key)) continue;
      const key = row.definition.key;
      if (!PUBLIC_RUNTIME_FILTER_KEYS.has(key)) continue;
      const label = row.labelOverride?.trim() || row.definition.name;
      const options = await this.buildContextualOptions(key, categoryIds, now);
      if (options === null) continue; // empty facet — hide
      out.push({
        key,
        label,
        filterType: row.definition.filterType,
        collapsed: row.collapsed,
        options,
      });
    }
    return out;
  }

  private async loadEnabledPublicFilterRows(slug: string) {
    const category = await this.prisma.client.catalogCategory.findFirst({
      where: { slug, visibility: 'VISIBLE' },
    });
    if (!category) throw new NotFoundException('Категория не найдена');

    let configured = await this.prisma.client.catalogCategoryFilter.findMany({
      where: { categoryId: category.id, enabled: true },
      include: { definition: true },
      orderBy: [{ position: 'asc' }],
    });

    if (configured.length === 0) {
      const keys = defaultFilterKeysForPreset(
        listingKindToFilterPreset(category.listingKind as never),
      );
      const definitions = await this.prisma.client.catalogFilterDefinition.findMany({
        where: { key: { in: keys }, supported: true },
      });
      const byKey = new Map(definitions.map((row) => [row.key, row]));
      configured = keys
        .map((key, position) => {
          const definition = byKey.get(key);
          if (!definition) return null;
          return {
            id: definition.id,
            categoryId: category.id,
            definitionId: definition.id,
            enabled: true,
            position,
            labelOverride: null,
            config: null,
            collapsed: false,
            version: 1,
            createdAt: new Date(),
            updatedAt: new Date(),
            definition,
          };
        })
        .filter((row): row is NonNullable<typeof row> => Boolean(row));
    }

    return configured;
  }

  /**
   * Returns options, or null when the filter should be hidden (empty facet).
   * price/promo return [] (still shown).
   */
  private async buildContextualOptions(
    key: CatalogFilterKey,
    categoryIds: string[],
    now: Date,
  ): Promise<CatalogFilterOptionDto[] | null> {
    const productWhere = {
      AND: [
        effectivelyPublishedWhere(now),
        { catalogCategoryId: { in: categoryIds } },
      ],
    };

    switch (key) {
      case 'price':
      case 'promo':
        return [];
      case 'composition_kind': {
        const kinds: Array<{ id: string; slug: string; name: string; kind: 'MONO' | 'MIXED' }> = [
          { id: 'MONO', slug: 'mono', name: 'Монобукеты', kind: 'MONO' },
          { id: 'MIXED', slug: 'mixed', name: 'Смешанные', kind: 'MIXED' },
        ];
        const present: CatalogFilterOptionDto[] = [];
        for (const row of kinds) {
          const count = await this.prisma.client.product.count({
            where: { AND: [productWhere, { compositionKind: row.kind }] },
          });
          if (count > 0) present.push({ id: row.id, slug: row.slug, name: row.name });
        }
        return present.length > 0 ? present : null;
      }
      case 'flower_type': {
        const rows = await this.prisma.client.flowerType.findMany({
          where: {
            visibility: 'VISIBLE',
            items: { some: { components: { some: { product: productWhere } } } },
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: { id: true, slug: true, name: true },
        });
        return rows.length > 0 ? rows : null;
      }
      case 'variety': {
        const rows = await this.prisma.client.flowerVariety.findMany({
          where: {
            visibility: 'VISIBLE',
            items: { some: { components: { some: { product: productWhere } } } },
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: { id: true, slug: true, name: true },
        });
        return rows.length > 0 ? rows : null;
      }
      case 'origin': {
        const rows = await this.prisma.client.flowerOrigin.findMany({
          where: {
            visibility: 'VISIBLE',
            items: { some: { components: { some: { product: productWhere } } } },
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: { id: true, slug: true, name: true },
        });
        return rows.length > 0 ? rows : null;
      }
      case 'occasion': {
        // Personal поводы only — calendar holidays live under /k-prazdniku.
        const rows = await this.prisma.client.occasion.findMany({
          where: {
            visibility: 'VISIBLE',
            kind: 'OCCASION',
            products: { some: { product: productWhere } },
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: { id: true, slug: true, name: true },
        });
        return rows.length > 0 ? rows : null;
      }
      case 'recipient': {
        const rows = await this.prisma.client.recipient.findMany({
          where: {
            visibility: 'VISIBLE',
            products: { some: { product: productWhere } },
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: { id: true, slug: true, name: true },
        });
        return rows.length > 0 ? rows : null;
      }
      case 'stem_height': {
        const present: CatalogFilterOptionDto[] = [];
        for (const band of HEIGHT_BANDS) {
          const bounds = heightBandWhere(band.id);
          if (!bounds) continue;
          const count = await this.prisma.client.product.count({
            where: {
              AND: [
                productWhere,
                {
                  components: {
                    some: { flowerItem: { stemLengthCm: bounds } },
                  },
                },
              ],
            },
          });
          if (count > 0) {
            present.push({ id: band.id, slug: band.id, name: band.label });
          }
        }
        return present.length > 0 ? present : null;
      }
      case 'bouquet_height': {
        const present: CatalogFilterOptionDto[] = [];
        for (const band of HEIGHT_BANDS) {
          const bounds = heightBandWhere(band.id);
          if (!bounds) continue;
          const count = await this.prisma.client.product.count({
            where: {
              AND: [productWhere, { bouquetHeightCm: bounds }],
            },
          });
          if (count > 0) {
            present.push({ id: band.id, slug: band.id, name: band.label });
          }
        }
        return present.length > 0 ? present : null;
      }
      default:
        return null;
    }
  }

}
