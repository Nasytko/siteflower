/**
 * Client-safe admin catalog contract helpers (no next/headers).
 * Wire shapes must match Nest admin DTOs under forbidNonWhitelisted.
 */

import { adminEndpoints, withQuery, type QueryValue } from './admin-endpoints';

/**
 * Canonical admin product list query — mirrors API `ProductListQueryDto` field names.
 * Do not send legacy aliases (`q`, `promotion`, singular `*Id`).
 */
export type ProductListQuery = {
  search?: string;
  lifecycle?: string;
  availability?: string;
  /** When true, only products with an effectively active promotion. */
  promotionalOnly?: boolean;
  productKind?: string;
  compositionKind?: string;
  occasionIds?: string | readonly string[];
  recipientIds?: string | readonly string[];
  /** Kept for gift subtype / legacy bookmarks — not primary IA. */
  catalogCategoryId?: string;
  flowerTypeId?: string;
  flowerVarietyId?: string;
  flowerOriginId?: string;
  familyId?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
};

const DEFAULT_PAGE_SIZE = 25;

/** Build wire query params accepted by Nest ProductListQueryDto. */
export function buildProductListQueryParams(
  query: ProductListQuery = {},
): Record<string, QueryValue> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
  return {
    page,
    pageSize,
    search: query.search,
    lifecycle: query.lifecycle,
    availability: query.availability,
    promotionalOnly: query.promotionalOnly === true ? true : undefined,
    productKind: query.productKind || undefined,
    compositionKind: query.compositionKind || undefined,
    occasionIds: query.occasionIds,
    recipientIds: query.recipientIds,
    catalogCategoryId: query.catalogCategoryId,
    flowerTypeId: query.flowerTypeId,
    flowerVarietyId: query.flowerVarietyId,
    flowerOriginId: query.flowerOriginId,
    familyId: query.familyId,
    sort: query.sort,
  };
}

/** Canonical body for PATCH /admin/catalog/products/:id (quick availability). */
export function buildProductAvailabilityPatchBody(
  expectedVersion: number,
  availability: string,
): { expectedVersion: number; availability: string } {
  return { expectedVersion, availability };
}

export function productsListPath(query: ProductListQuery = {}): string {
  return withQuery(adminEndpoints.products, buildProductListQueryParams(query));
}

/** Canonical body for PUT /admin/catalog/products/:id/promotion */
export function buildProductPromotionBody(input: {
  expectedVersion: number;
  enabled: boolean;
  type: 'PERCENT' | 'FIXED';
  percentOff?: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
  variantSalePrices?: Array<{ variantId: string; salePriceMinor: string }>;
}): {
  expectedVersion: number;
  enabled: boolean;
  type: 'PERCENT' | 'FIXED';
  percentOff?: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
  variantSalePrices?: Array<{ variantId: string; salePriceMinor: string }>;
} {
  return {
    expectedVersion: input.expectedVersion,
    enabled: input.enabled,
    type: input.type,
    ...(input.type === 'PERCENT' ? { percentOff: input.percentOff ?? null } : {}),
    startsAt: input.startsAt ?? null,
    endsAt: input.endsAt ?? null,
    ...(input.variantSalePrices ? { variantSalePrices: input.variantSalePrices } : {}),
  };
}
