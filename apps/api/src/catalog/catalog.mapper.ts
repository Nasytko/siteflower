/**
 * Prisma row → DTO mapping for the catalog.
 * Media URLs arrive through a resolver so mapping stays free of storage details.
 * Promotion pricing is always derived server-side (see promotion.util).
 */
import type { Prisma } from '@bouquet-one/database';
import {
  publicProductCompositionSummary,
  resolveProductDescription,
  resolveProductMetaDescription,
  defaultProductSeoTitle,
  derivePriceRange,
  flowerItemDisplayName,
  type BestsellerGroupAdminDto,
  type BestsellerGroupPublicDto,
  type BudgetRangeDto,
  type BudgetRangePublicDto,
  type PriceRangeDto,
  productCardSubtitle,
  type ProductAdminDto,
  type ProductFamilyDto,
  type ProductFamilyMemberDto,
  type ProductListItemDto,
  type ProductMediaDto,
  type ProductOptionGroupDto,
  type ProductOptionValueDto,
  type ProductPromotionAdminDto,
  type ProductPublicDto,
  type SeoFieldsDto,
  type TaxonomyAdminDto,
  type TaxonomyPublicDto,
  type TaxonomyRefDto,
  type TaxonomyVisibility,
} from '@bouquet-one/contracts';
import { activeVariantPrices } from './catalog.logic';
import {
  LIST_IMAGE_TARGET_WIDTH,
  pickDerivativeStorageUrl,
} from '../media/media-url.util';
import { toFlowerItemDto, type FlowerItemRow } from './flower-item.util';
import {
  buildPublicPromotionDto,
  effectiveVariantPriceMinor,
  type PromotionRow,
} from './promotion.util';

export type MediaUrlResolver = (storageKey: string) => string;

export const PRODUCT_INCLUDE = {
  catalogCategory: true,
  familyMember: { include: { family: { select: { id: true, name: true, version: true } } } },
  variants: { orderBy: { sortOrder: 'asc' } },
  components: {
    orderBy: { sortOrder: 'asc' },
    include: {
      flowerItem: {
        include: {
          flowerType: { select: { id: true, slug: true, name: true, compositionClass: true } },
          flowerForm: { select: { id: true, slug: true, name: true } },
          flowerVariety: { select: { id: true, slug: true, name: true } },
          flowerOrigin: { select: { id: true, slug: true, name: true } },
        },
      },
    },
  },
  media: {
    orderBy: { sortOrder: 'asc' },
    include: { mediaAsset: { include: { derivatives: { orderBy: { width: 'asc' } } } } },
  },
  occasions: { include: { occasion: true } },
  recipients: { include: { recipient: true } },
  traits: { include: { trait: { select: { key: true } } } },
  promotion: { include: { variantPrices: true } },
  bestsellerLinks: { select: { groupId: true, sortOrder: true } },
  optionGroups: {
    orderBy: { sortOrder: 'asc' },
    include: {
      values: {
        orderBy: { sortOrder: 'asc' },
        include: {
          variantPrices: true,
          addon: {
            include: { priceTiers: { orderBy: { sortOrder: 'asc' } } },
          },
        },
      },
    },
  },
} satisfies Prisma.ProductInclude;

export type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof PRODUCT_INCLUDE }>;

function mapOptionValueDto(
  value: ProductWithRelations['optionGroups'][number]['values'][number],
): ProductOptionValueDto {
  const pricingMode = value.addon?.pricingMode ?? 'FIXED';
  const tiers =
    pricingMode === 'TIERED'
      ? (value.addon?.priceTiers ?? []).map((tier) => ({
          id: tier.id,
          maxBaseMinor: tier.maxBaseMinor?.toString() ?? null,
          surchargeMinor: tier.surchargeMinor.toString(),
          sortOrder: tier.sortOrder,
        }))
      : [];
  return {
    id: value.id,
    groupId: value.groupId,
    addonId: value.addonId ?? null,
    name: value.name,
    erpSku: value.erpSku ?? null,
    surchargeMinor: value.surchargeMinor.toString(),
    pricingMode,
    tiers,
    chargeMode: value.chargeMode,
    sortOrder: value.sortOrder,
    active: value.active,
    variantSurcharges: Object.fromEntries(
      value.variantPrices.map((row) => [row.variantId, row.surchargeMinor.toString()]),
    ),
  };
}

/** Active add-on groups for storefront pricing (ERP SKUs stripped; checkout re-resolves). */
function toPublicOptionGroups(product: ProductWithRelations): ProductOptionGroupDto[] {
  return (product.optionGroups ?? [])
    .map((group) => ({
      id: group.id,
      productId: group.productId,
      name: group.name,
      selection: group.selection,
      required: group.required,
      sortOrder: group.sortOrder,
      values: group.values
        .filter((value) => value.active)
        .map((value) => ({ ...mapOptionValueDto(value), erpSku: null })),
    }))
    .filter((group) => group.values.length > 0);
}

/** Shared shape of the SEO-bearing taxonomy tables (occasions, recipients). */
export type TaxonomyRecord = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
  visibility: TaxonomyVisibility;
  version: number;
  seoTitle: string | null;
  seoDescription: string | null;
  noIndex: boolean;
  createdAt: Date;
  updatedAt: Date;
  kind?: 'OCCASION' | 'HOLIDAY';
};

export function toTaxonomyRef(row: { id: string; slug: string; name: string }): TaxonomyRefDto {
  return { id: row.id, slug: row.slug, name: row.name };
}

export function toTaxonomyAdminDto(row: TaxonomyRecord): TaxonomyAdminDto {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    sortOrder: row.sortOrder,
    visibility: row.visibility,
    version: row.version,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    noIndex: row.noIndex,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toBudgetRangeAdminDto(row: {
  id: string;
  label: string;
  minMinor: bigint | null;
  maxMinor: bigint | null;
  sortOrder: number;
  active: boolean;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}): BudgetRangeDto {
  return {
    id: row.id,
    label: row.label,
    minMinor: row.minMinor?.toString() ?? null,
    maxMinor: row.maxMinor?.toString() ?? null,
    sortOrder: row.sortOrder,
    active: row.active,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toBudgetRangePublicDto(row: {
  id: string;
  label: string;
  minMinor: bigint | null;
  maxMinor: bigint | null;
}): BudgetRangePublicDto {
  return {
    id: row.id,
    label: row.label,
    minMinor: row.minMinor?.toString() ?? null,
    maxMinor: row.maxMinor?.toString() ?? null,
  };
}

export function toTaxonomyPublicDto(
  row: TaxonomyRecord,
  kind: TaxonomyPublicDto['kind'],
): TaxonomyPublicDto {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    kind,
    seo: {
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      noIndex: row.noIndex,
      resolvedTitle: row.seoTitle ?? `${row.name} | BUKET №1`,
      resolvedDescription:
        row.seoDescription ??
        row.description ??
        `${row.name} — доставка цветов по Гродно | BUKET №1`,
    },
  };
}

/** Promotion row in the shape the pricing helpers expect. */
export function toPromotionRow(product: ProductWithRelations): PromotionRow | null {
  if (!product.promotion) return null;
  return {
    enabled: product.promotion.enabled,
    type: product.promotion.type,
    percentOff: product.promotion.percentOff,
    startsAt: product.promotion.startsAt,
    endsAt: product.promotion.endsAt,
    variantPrices: product.promotion.variantPrices.map((row) => ({
      variantId: row.variantId,
      salePriceMinor: row.salePriceMinor,
    })),
  };
}

function toProductSeo(product: ProductWithRelations): SeoFieldsDto {
  return {
    seoTitle: product.seoTitle,
    seoDescription: product.seoDescription,
    noIndex: product.noIndex,
    resolvedTitle:
      product.seoTitle ?? defaultProductSeoTitle(product.name, product.productKind),
    resolvedDescription: resolveProductMetaDescription({
      name: product.name,
      seoDescription: product.seoDescription,
      shortDescription: product.shortDescription,
      description: product.description,
      productKind: product.productKind,
    }),
  };
}

export function toProductMediaDto(
  media: ProductWithRelations['media'][number],
  urlFor: MediaUrlResolver,
): ProductMediaDto {
  return {
    id: media.id,
    mediaAssetId: media.mediaAssetId,
    sortOrder: media.sortOrder,
    isPrimary: media.isPrimary,
    alt: media.alt,
    caption: media.caption,
    url: urlFor(media.mediaAsset.storageKey),
    width: media.mediaAsset.width,
    height: media.mediaAsset.height,
    mimeType: media.mediaAsset.mimeType,
    derivatives: media.mediaAsset.derivatives.map((derivative) => ({
      width: derivative.width,
      format: derivative.format,
      url: urlFor(derivative.storageKey),
    })),
  };
}

function primaryMedia(product: ProductWithRelations) {
  return product.media.find((item) => item.isPrimary) ?? product.media[0] ?? null;
}

/** First FlowerItem in composition order — source for type/variety/origin display. */
export function primaryFlowerItem(product: ProductWithRelations) {
  for (const component of product.components) {
    if (component.flowerItem) return component.flowerItem;
  }
  return null;
}

/**
 * Display attrs for cards/PDP.
 * - Type/variety/origin and stem height come from composition FlowerItem only.
 * - heightCm here is bouquet/card height (product.bouquetHeightCm).
 */
export function productDisplayFlowerAttrs(product: ProductWithRelations): {
  heightCm: number | null;
  stemHeightCm: number | null;
  originName: string | null;
  varietyName: string | null;
  flowerOrigin: TaxonomyRefDto | null;
} {
  const item = primaryFlowerItem(product);
  return {
    heightCm: product.bouquetHeightCm ?? null,
    stemHeightCm: item?.stemLengthCm ?? null,
    originName: item?.flowerOrigin?.name ?? null,
    varietyName: item?.flowerVariety?.name ?? null,
    flowerOrigin: item?.flowerOrigin ? toTaxonomyRef(item.flowerOrigin) : null,
  };
}

function defaultVariantForList(
  product: ProductWithRelations,
  now: Date,
): ProductListItemDto['defaultVariant'] {
  const promo = toPromotionRow(product);
  const active = product.variants
    .filter((variant) => variant.status === 'ACTIVE')
    .slice()
    .sort((a, b) => {
      const byOrder = a.sortOrder - b.sortOrder;
      if (byOrder !== 0) return byOrder;
      if (a.priceMinor === b.priceMinor) return 0;
      return a.priceMinor < b.priceMinor ? -1 : 1;
    });
  const pick = active[0];
  if (!pick) return null;
  return {
    id: pick.id,
    name: pick.name,
    priceMinor: effectiveVariantPriceMinor(pick, promo, now).toString(),
  };
}

function toVariantDtos(product: ProductWithRelations, now: Date) {
  const promo = toPromotionRow(product);
  return product.variants.map((variant) => ({
    id: variant.id,
    name: variant.name,
    priceMinor: variant.priceMinor.toString(),
    effectivePriceMinor: effectiveVariantPriceMinor(variant, promo, now).toString(),
    sortOrder: variant.sortOrder,
    status: variant.status,
  }));
}

export function toPromotionAdminDto(
  product: ProductWithRelations,
  now: Date,
): ProductPromotionAdminDto | null {
  if (!product.promotion) return null;
  const promo = toPromotionRow(product);
  // Same discount truth as the public catalog — not schedule-only.
  const publicPromo = buildPublicPromotionDto(
    product.currency,
    product.variants,
    promo,
    now,
  );
  return {
    enabled: product.promotion.enabled,
    type: product.promotion.type,
    percentOff: product.promotion.percentOff,
    startsAt: product.promotion.startsAt?.toISOString() ?? null,
    endsAt: product.promotion.endsAt?.toISOString() ?? null,
    variantSalePrices: product.promotion.variantPrices.map((row) => ({
      variantId: row.variantId,
      salePriceMinor: row.salePriceMinor.toString(),
    })),
    version: product.promotion.version,
    currentlyEffective: publicPromo !== null,
  };
}

export function toProductAdminDto(
  product: ProductWithRelations,
  urlFor: MediaUrlResolver,
  now = new Date(),
  family: ProductFamilyDto | null = null,
): ProductAdminDto {
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    shortDescription: product.shortDescription,
    description: product.description,
    erpSku: product.erpSku ?? null,
    lifecycle: product.lifecycle,
    availability: product.availability,
    heightCm: product.bouquetHeightCm ?? null,
    productKind: product.productKind,
    compositionKind: product.compositionKind,
    catalogCategoryId: product.catalogCategoryId,
    catalogCategory: product.catalogCategory ? toTaxonomyRef(product.catalogCategory) : null,
    family:
      family ??
      (product.familyMember
        ? {
            id: product.familyMember.family.id,
            name: product.familyMember.family.name,
            version: product.familyMember.family.version,
            members: [],
          }
        : null),
    currency: product.currency,
    publishedAt: product.publishedAt?.toISOString() ?? null,
    publishAt: product.publishAt?.toISOString() ?? null,
    unpublishAt: product.unpublishAt?.toISOString() ?? null,
    version: product.version,
    seoTitle: product.seoTitle,
    seoDescription: product.seoDescription,
    noIndex: product.noIndex,
    seo: toProductSeo(product),
    price: activeVariantPrices(product.currency, product.variants),
    promotion: toPromotionAdminDto(product, now),
    variants: toVariantDtos(product, now),
    components: product.components.map((component) => ({
      id: component.id,
      flowerItemId: component.flowerItemId,
      flowerItem: component.flowerItem
        ? toFlowerItemDto(component.flowerItem as FlowerItemRow)
        : null,
      sortOrder: component.sortOrder,
      displayName: component.flowerItem
        ? flowerItemDisplayName({
            typeName: component.flowerItem.flowerType.name,
            formName: component.flowerItem.flowerForm?.name ?? null,
            varietyName: component.flowerItem.flowerVariety?.name ?? null,
            originName: component.flowerItem.flowerOrigin?.name ?? null,
            stemLengthCm: component.flowerItem.stemLengthCm,
          })
        : '',
    })),
    optionGroups: (product.optionGroups ?? []).map((group) => ({
      id: group.id,
      productId: group.productId,
      name: group.name,
      selection: group.selection,
      required: group.required,
      sortOrder: group.sortOrder,
      values: group.values.map((value) => mapOptionValueDto(value)),
    })),
    media: product.media.map((media) => toProductMediaDto(media, urlFor)),
    occasions: product.occasions.map((link) => toTaxonomyRef(link.occasion)),
    recipients: product.recipients.map((link) => toTaxonomyRef(link.recipient)),
    traitKeys: product.traits.map((link) => link.trait.key),
    bestsellerGroupIds: product.bestsellerLinks.map((link) => link.groupId),
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
    createdByName: null,
    updatedByName: null,
  };
}

export function toProductPublicDto(
  product: ProductWithRelations,
  urlFor: MediaUrlResolver,
  now = new Date(),
  family: ProductFamilyDto | null = null,
): ProductPublicDto {
  const price: PriceRangeDto =
    activeVariantPrices(product.currency, product.variants) ??
    derivePriceRange(product.currency, [0n])!;
  const promo = toPromotionRow(product);
  const resolvedFamily =
    family ??
    (product.familyMember
      ? {
          id: product.familyMember.family.id,
          name: product.familyMember.family.name,
          version: product.familyMember.family.version,
          members: [],
        }
      : null);

  const displayFlower = productDisplayFlowerAttrs(product);
  // Task 03: one canonical body for storefront; both fields carry the same resolved
  // text for API compat. PDP must render a single block (not both).
  const resolvedDescription = resolveProductDescription({
    shortDescription: product.shortDescription,
    description: product.description,
  });
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    shortDescription: resolvedDescription,
    description: resolvedDescription,
    availability: product.availability,
    heightCm: product.bouquetHeightCm ?? null,
    productKind: product.productKind,
    compositionKind: product.compositionKind,
    catalogCategory: product.catalogCategory ? toTaxonomyRef(product.catalogCategory) : null,
    family: resolvedFamily
      ? {
          ...resolvedFamily,
          members: resolvedFamily.members.map((member) => ({
            ...member,
            isCurrent: member.productId === product.id,
          })),
        }
      : null,
    cardSubtitle: productCardSubtitle({
      name: product.name,
      heightCm: displayFlower.heightCm,
      originName: displayFlower.originName,
      varietyName: displayFlower.varietyName,
    }),
    currency: product.currency,
    price,
    promotion: buildPublicPromotionDto(product.currency, product.variants, promo, now),
    seo: toProductSeo(product),
    variants: product.variants
      .filter((variant) => variant.status === 'ACTIVE')
      .map((variant) => ({
        id: variant.id,
        name: variant.name,
        priceMinor: variant.priceMinor.toString(),
        effectivePriceMinor: effectiveVariantPriceMinor(variant, promo, now).toString(),
        sortOrder: variant.sortOrder,
      })),
    // Public composition: identity for SEO filters only — no exact recipe quantities.
    components: product.components.map((component) => ({
      displayName: component.flowerItem
        ? flowerItemDisplayName({
            typeName: component.flowerItem.flowerType.name,
            formName: component.flowerItem.flowerForm?.name ?? null,
            varietyName: component.flowerItem.flowerVariety?.name ?? null,
            originName: component.flowerItem.flowerOrigin?.name ?? null,
            stemLengthCm: component.flowerItem.stemLengthCm,
          })
        : '',
      flowerSlug: component.flowerItem?.flowerType?.slug ?? null,
      imageUrl: component.flowerItem?.imageUrl ?? null,
    })),
    optionGroups: toPublicOptionGroups(product),
    media: product.media.map((media) => {
      const dto = toProductMediaDto(media, urlFor);
      return {
        url: dto.url,
        alt: dto.alt,
        isPrimary: dto.isPrimary,
        sortOrder: dto.sortOrder,
        width: dto.width,
        height: dto.height,
        derivatives: dto.derivatives,
      };
    }),
    occasions: product.occasions.map((link) => toTaxonomyRef(link.occasion)),
    recipients: product.recipients.map((link) => toTaxonomyRef(link.recipient)),
  };
}

export function toProductListItemDto(
  product: ProductWithRelations,
  urlFor: MediaUrlResolver,
  now = new Date(),
): ProductListItemDto {
  const primary = primaryMedia(product);
  const displayFlower = productDisplayFlowerAttrs(product);
  const summaryInput = {
    productKind: product.productKind,
    catalogCategoryName: product.catalogCategory?.name ?? null,
    components: product.components.map((row) => ({
      flowerItem: row.flowerItem
        ? {
            flowerType: row.flowerItem.flowerType
              ? {
                  name: row.flowerItem.flowerType.name,
                  compositionClass: row.flowerItem.flowerType.compositionClass,
                }
              : null,
            flowerVariety: row.flowerItem.flowerVariety
              ? { name: row.flowerItem.flowerVariety.name }
              : null,
          }
        : null,
    })),
  };
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    lifecycle: product.lifecycle,
    availability: product.availability,
    version: product.version,
    heightCm: product.bouquetHeightCm ?? null,
    productKind: product.productKind ?? 'BOUQUET',
    compositionKind: product.compositionKind ?? 'UNKNOWN',
    compositionSummary: publicProductCompositionSummary(summaryInput),
    catalogCategory: product.catalogCategory ? toTaxonomyRef(product.catalogCategory) : null,
    family: product.familyMember
      ? { id: product.familyMember.family.id, name: product.familyMember.family.name }
      : null,
    cardSubtitle: productCardSubtitle({
      name: product.name,
      heightCm: displayFlower.heightCm,
      originName: displayFlower.originName,
      varietyName: displayFlower.varietyName,
    }),
    stemLengthCm: product.productKind === 'STEM' ? displayFlower.stemHeightCm : null,
    price: activeVariantPrices(product.currency, product.variants),
    promotion: buildPublicPromotionDto(
      product.currency,
      product.variants,
      toPromotionRow(product),
      now,
    ),
    defaultVariant: defaultVariantForList(product, now),
    primaryImageUrl: primary
      ? pickDerivativeStorageUrl(
          primary.mediaAsset.storageKey,
          primary.mediaAsset.derivatives.map((d) => ({
            width: d.width,
            format: d.format,
            storageKey: d.storageKey,
          })),
          urlFor,
          LIST_IMAGE_TARGET_WIDTH,
        )
      : null,
    updatedAt: product.updatedAt.toISOString(),
    bestsellerGroupIds: product.bestsellerLinks.map((link) => link.groupId),
    recipients: product.recipients
      .filter((link) => link.recipient.visibility === 'VISIBLE')
      .map((link) => toTaxonomyRef(link.recipient)),
    occasions: product.occasions
      .filter((link) => link.occasion.visibility === 'VISIBLE')
      .map((link) => toTaxonomyRef(link.occasion)),
    activeVariantCount: product.variants.filter((variant) => variant.status === 'ACTIVE').length,
    requiresOptionChoice: (product.optionGroups ?? []).some(
      (group) => group.required && group.values.some((value) => value.active),
    ),
    optionGroups: toPublicOptionGroups(product),
  };
}

/** Build a family DTO from already-loaded member products (sorted). */
export function toProductFamilyDto(
  family: { id: string; name: string; version: number },
  members: Array<{
    productId: string;
    sortOrder: number;
    product: ProductWithRelations;
  }>,
  urlFor: MediaUrlResolver,
  currentProductId?: string,
): ProductFamilyDto {
  const now = new Date();
  const mapped: ProductFamilyMemberDto[] = members
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((member) => {
      const primary = primaryMedia(member.product);
      const displayFlower = productDisplayFlowerAttrs(member.product);
      const promo = buildPublicPromotionDto(
        member.product.currency,
        member.product.variants,
        toPromotionRow(member.product),
        now,
      );
      return {
        productId: member.productId,
        slug: member.product.slug,
        name: member.product.name,
        sortOrder: member.sortOrder,
        // Family chips: bouquet height, else stem height for stem-SKU products.
        heightCm: displayFlower.stemHeightCm ?? displayFlower.heightCm,
        flowerOrigin: displayFlower.flowerOrigin,
        price: activeVariantPrices(member.product.currency, member.product.variants),
        primaryImageUrl: primary
          ? pickDerivativeStorageUrl(
              primary.mediaAsset.storageKey,
              primary.mediaAsset.derivatives.map((d) => ({
                width: d.width,
                format: d.format,
                storageKey: d.storageKey,
              })),
              urlFor,
              LIST_IMAGE_TARGET_WIDTH,
            )
          : null,
        availability: member.product.availability,
        lifecycle: member.product.lifecycle,
        isCurrent: currentProductId ? member.productId === currentProductId : undefined,
        percentOff: promo?.percentOff ?? null,
      };
    });
  return {
    id: family.id,
    name: family.name,
    version: family.version,
    members: mapped,
  };
}

export type BestsellerGroupWithProducts = {
  id: string;
  slug: string;
  name: string;
  title: string | null;
  sortOrder: number;
  active: boolean;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  products: Array<{ productId: string; sortOrder: number }>;
};

export function toBestsellerGroupAdminDto(
  group: BestsellerGroupWithProducts,
  productsById: Map<string, ProductListItemDto>,
): BestsellerGroupAdminDto {
  return {
    id: group.id,
    slug: group.slug,
    name: group.name,
    title: group.title,
    sortOrder: group.sortOrder,
    active: group.active,
    version: group.version,
    products: [...group.products]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((link) => ({
        productId: link.productId,
        sortOrder: link.sortOrder,
        product: productsById.get(link.productId) ?? null,
      })),
    createdAt: group.createdAt.toISOString(),
    updatedAt: group.updatedAt.toISOString(),
  };
}

export function toBestsellerGroupPublicDto(
  group: BestsellerGroupWithProducts,
  productsById: Map<string, ProductListItemDto>,
): BestsellerGroupPublicDto {
  return {
    id: group.id,
    slug: group.slug,
    name: group.name,
    title: group.title,
    products: [...group.products]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((link) => productsById.get(link.productId))
      .filter((product): product is ProductListItemDto => Boolean(product)),
  };
}
