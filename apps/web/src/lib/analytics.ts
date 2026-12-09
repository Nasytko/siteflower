/**
 * Typed analytics abstraction — no-op until a provider is selected.
 * Never send PII or fingerprints.
 */

export type AnalyticsEventMap = {
  view_home: Record<string, never>;
  view_catalog: { filters?: string };
  view_product: { slug: string };
  select_filter: { key: string; value: string };
  add_to_favorites: { productId: string; slug: string };
  remove_from_favorites: { productId: string; slug: string };
  add_to_cart: {
    productId: string;
    variantId: string;
    quantity: number;
    productKind?: string;
  };
  remove_from_cart: { variantId: string };
  view_cart: { itemCount: number };
  begin_checkout: { itemCount: number };
  select_fulfillment: { type: string };
  order_created: { orderNumber: string; fulfillmentType: string };
  menu_open: Record<string, never>;
  home_choose_bouquet: Record<string, never>;
  catalog_link: { target: 'roses' | 'bouquets' | 'catalog' | 'cart'; placement: string };
  favorites_open: { placement: string };
  contact_click: { channel: 'telegram' | 'phone' | 'instagram' | 'route'; placement: string };
  /**
   * Rose decoration funnel (§ 13). Product/variant/shade ids only — no names, no PII, and no
   * new paid provider; the ids are opaque uuids.
   */
  rose_decoration_opened: {
    productId: string;
    variantId: string;
    quantity: number;
    entry: 'catalog' | 'product' | 'cart';
  };
  rose_decoration_type_selected: {
    productId: string;
    decoration: 'ribbon' | 'wrap';
    variantId?: string;
    entry?: 'catalog' | 'product' | 'cart';
  };
  rose_decoration_shade_selected: {
    productId: string;
    decoration: 'ribbon' | 'wrap';
    shadeId: string;
    variantId?: string;
    entry?: 'catalog' | 'product' | 'cart';
    /** true when the buyer left the shade to the florist. */
    floristChoice: boolean;
  };
  rose_decoration_confirmed: {
    productId: string;
    variantId: string;
    quantity?: number;
    decoration: 'ribbon' | 'wrap';
    shadeId: string;
    totalMinor?: string;
    entry?: 'catalog' | 'product' | 'cart';
  };
  rose_decoration_dismissed: {
    productId: string;
    entry: 'catalog' | 'product' | 'cart';
  };
  rose_added_to_cart: {
    productId: string;
    variantId: string;
    quantity: number;
    decoration: 'ribbon' | 'wrap';
    shadeId: string;
    totalMinor: string;
  };
};

export type AnalyticsEventName = keyof AnalyticsEventMap;

export function trackEvent<E extends AnalyticsEventName>(
  event: E,
  payload: AnalyticsEventMap[E],
): void {
  if (process.env.NODE_ENV === 'development') {
    console.debug('[analytics]', event, payload);
  }
}
