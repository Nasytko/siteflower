/**
 * Checkout & Orders contracts (Phase 4).
 * Prices are always server-authoritative minor-unit strings.
 */

import type { CommercialAvailability, ProductKind } from './catalog';

/** Per-line cap for bouquets, gifts and other unit products. */
export const MAX_LINE_QUANTITY = 20;
/** STEM lines are stems inside one bouquet (e.g. 51 roses). */
export const MAX_STEM_LINE_QUANTITY = 101;
/** Roses are sold from 3 stems per bouquet. */
export const MIN_STEM_LINE_QUANTITY = 3;

export function maxLineQuantity(productKind: ProductKind | null | undefined): number {
  return productKind === 'STEM' ? MAX_STEM_LINE_QUANTITY : MAX_LINE_QUANTITY;
}

export function minLineQuantity(productKind: ProductKind | null | undefined): number {
  return productKind === 'STEM' ? MIN_STEM_LINE_QUANTITY : 1;
}

/** Clamp a requested quantity into the allowed range for the product kind. */
export function clampLineQuantity(
  productKind: ProductKind | null | undefined,
  quantity: number,
): number {
  const n = Number.isFinite(quantity) ? Math.trunc(quantity) : 0;
  return Math.min(maxLineQuantity(productKind), Math.max(minLineQuantity(productKind), n));
}

export const FULFILLMENT_TYPES = ['DELIVERY', 'PICKUP'] as const;
export type FulfillmentType = (typeof FULFILLMENT_TYPES)[number];

export const ORDER_STATUSES = [
  'RECEIVED',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'DELIVERING',
  'COMPLETED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_EVENT_TYPES = [
  'ORDER_CREATED',
  'ORDER_CONFIRMED',
  'ORDER_PREPARING',
  'ORDER_READY',
  'ORDER_OUT_FOR_DELIVERY',
  'ORDER_COMPLETED',
  'ORDER_CANCELLED',
  'PAYMENT_STATUS_CHANGED',
] as const;
export type OrderEventType = (typeof ORDER_EVENT_TYPES)[number];

/** Checkout payment method — independent of OrderStatus / ERP sync. */
export const PAYMENT_METHODS = ['CASH_ON_DELIVERY', 'CARD_ONLINE'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 * Website payment lifecycle.
 * CASH_ON_DELIVERY → NOT_REQUIRED (expected offline; never FAILED).
 * CARD_ONLINE → AWAITING_PAYMENT until provider webhook (not redirect).
 */
export const PAYMENT_STATUSES = [
  'NOT_REQUIRED',
  'AWAITING_PAYMENT',
  'PAID',
  'FAILED',
  'CANCELLED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ERP_SYNC_STATUSES = [
  'PENDING',
  'RETRYING',
  'SYNCED',
  'FAILED',
  'DISABLED',
] as const;
export type ErpSyncStatus = (typeof ERP_SYNC_STATUSES)[number];

export const TELEGRAM_NOTIFY_STATUSES = [
  'PENDING',
  'RETRYING',
  'SENT',
  'FAILED',
  'SKIPPED',
  'DISABLED',
] as const;
export type TelegramNotifyStatus = (typeof TELEGRAM_NOTIFY_STATUSES)[number];

export const INTEGRATION_CHANNELS = ['ERP', 'TELEGRAM'] as const;
export type IntegrationChannel = (typeof INTEGRATION_CHANNELS)[number];

export const INTEGRATION_ATTEMPT_OUTCOMES = ['SUCCESS', 'FAILURE', 'SKIPPED'] as const;
export type IntegrationAttemptOutcome = (typeof INTEGRATION_ATTEMPT_OUTCOMES)[number];

export function paymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'CASH_ON_DELIVERY':
      return 'Наличные при получении';
    case 'CARD_ONLINE':
      return 'Картой онлайн';
    default: {
      const _e: never = method;
      return _e;
    }
  }
}

export function paymentStatusLabel(status: PaymentStatus): string {
  switch (status) {
    case 'NOT_REQUIRED':
      return 'Оплата при получении';
    case 'AWAITING_PAYMENT':
      return 'Ожидает оплаты';
    case 'PAID':
      return 'Оплачен';
    case 'FAILED':
      return 'Оплата не прошла';
    case 'CANCELLED':
      return 'Оплата отменена';
    default: {
      const _e: never = status;
      return _e;
    }
  }
}

export function erpSyncStatusLabel(status: ErpSyncStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Ожидает ERP';
    case 'RETRYING':
      return 'Повтор ERP';
    case 'SYNCED':
      return 'ERP синхронизирован';
    case 'FAILED':
      return 'Ошибка ERP';
    case 'DISABLED':
      return 'ERP отключён';
    default: {
      const _e: never = status;
      return _e;
    }
  }
}

export function telegramNotifyStatusLabel(status: TelegramNotifyStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Ожидает Telegram';
    case 'RETRYING':
      return 'Повтор Telegram';
    case 'SENT':
      return 'Telegram отправлен';
    case 'FAILED':
      return 'Ошибка Telegram';
    case 'SKIPPED':
      return 'Telegram пропущен';
    case 'DISABLED':
      return 'Telegram отключён';
    default: {
      const _e: never = status;
      return _e;
    }
  }
}

/** Default payment fields for a chosen checkout method. */
export function defaultPaymentForMethod(method: PaymentMethod): {
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
} {
  if (method === 'CARD_ONLINE') {
    return { paymentMethod: method, paymentStatus: 'AWAITING_PAYMENT' };
  }
  return { paymentMethod: 'CASH_ON_DELIVERY', paymentStatus: 'NOT_REQUIRED' };
}

export const TIME_WINDOW_APPLIES_TO = ['DELIVERY', 'PICKUP', 'BOTH'] as const;
export type TimeWindowAppliesTo = (typeof TIME_WINDOW_APPLIES_TO)[number];

export type TimeWindowDto = {
  id: string;
  label: string;
  /** Minutes from midnight Europe/Minsk (inclusive start). */
  startMinutes: number;
  /** Minutes from midnight Europe/Minsk (exclusive end). */
  endMinutes: number;
  active: boolean;
  sortOrder: number;
  appliesTo: TimeWindowAppliesTo;
};

export type FulfillmentSettingsPublicDto = {
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  deliveryFeeMinor: string;
  currency: 'BYN';
  minLeadTimeMinutes: number;
  maxAdvanceDays: number;
  timeWindows: TimeWindowDto[];
  pickupInstructions: string | null;
  /** Business timezone for fulfillment dates (IANA). */
  businessTimezone: string;
  /** Today's calendar date in business timezone (YYYY-MM-DD). */
  todayBusinessDate: string;
};

export type FulfillmentSettingsAdminDto = FulfillmentSettingsPublicDto & {
  version: number;
  updatedAt: string;
};

export type UpdateFulfillmentSettingsDto = {
  expectedVersion: number;
  deliveryEnabled?: boolean;
  pickupEnabled?: boolean;
  deliveryFeeMinor?: string;
  minLeadTimeMinutes?: number;
  maxAdvanceDays?: number;
  timeWindows?: TimeWindowDto[];
  pickupInstructions?: string | null;
};

/** Client cart line — no prices (server resolves option surcharges). */
export type CheckoutCartLineInput = {
  productId: string;
  variantId: string;
  quantity: number;
  /** Selected ProductOptionValue ids (server-validated). */
  optionValueIds?: string[];
  /**
   * Shade picked for a decoration option value. Only the ids travel: the name/HEX are
   * re-read from the server palette, so a browser cannot invent a colour or a price.
   * An unknown or deactivated shade is OPTION_INVALID — never silently downgraded.
   */
  decorShade?: { valueId: string; shadeId: string };
};

export type CheckoutValidateIssueCode =
  | 'PRODUCT_UNAVAILABLE'
  | 'VARIANT_UNAVAILABLE'
  | 'QUANTITY_INVALID'
  | 'PRICE_CHANGED'
  | 'NOT_FOUND'
  | 'OPTION_INVALID';

export type CheckoutValidateIssueDto = {
  code: CheckoutValidateIssueCode;
  productId: string;
  variantId: string;
  message: string;
  /** Previous display minor if PRICE_CHANGED (optional UX hint from client). */
  previousUnitPriceMinor?: string;
  currentUnitPriceMinor?: string;
};

export type CheckoutOptionSnapshotDto = {
  groupId: string;
  groupName: string;
  valueId: string;
  valueName: string;
  surchargeMinor: string;
  chargeMode: 'PER_LINE' | 'PER_UNIT';
  /** ERP article for the option value at order time; null/omit on legacy. */
  erpSku?: string | null;
  /** Decoration shade at order time; null/omit when the option has no palette or on legacy. */
  shadeId?: string | null;
  shadeName?: string | null;
  /** '#rrggbb' at order time, or null for the florist-choice shade. */
  shadeHex?: string | null;
};

export type CheckoutValidatedLineDto = {
  productId: string;
  variantId: string;
  quantity: number;
  productName: string;
  productSlug: string;
  variantName: string;
  primaryImageUrl: string | null;
  availability: CommercialAvailability;
  /**
   * Variant unit after promotion, excluding options (historical OrderItem.unitPriceMinor).
   * Equals baseUnitPriceMinor on validated lines.
   */
  unitPriceMinor: string;
  /** Explicit pre-option variant unit (same value as unitPriceMinor). */
  baseUnitPriceMinor: string;
  /** Line-level option surcharges (not baked into unitPriceMinor). */
  optionsTotalMinor: string;
  /** Public validate omits option `erpSku`; server snapshots keep it internally. */
  optionsSnapshot: CheckoutOptionSnapshotDto[];
  /** unitPriceMinor * quantity + optionsTotalMinor */
  lineTotalMinor: string;
  currency: 'BYN';
};

export type CheckoutValidateRequest = {
  items: CheckoutCartLineInput[];
  /** Optional prior display prices for PRICE_CHANGED messaging. */
  priorUnitPrices?: Array<{ variantId: string; unitPriceMinor: string }>;
  /**
   * When set, deliveryFeeMinor/totalMinor reflect this fulfillment mode
   * (PICKUP → fee 0). Omit only for legacy clients.
   */
  fulfillmentType?: FulfillmentType;
};

export type CheckoutValidateResponse = {
  ok: boolean;
  currency: 'BYN';
  items: CheckoutValidatedLineDto[];
  issues: CheckoutValidateIssueDto[];
  subtotalMinor: string;
  deliveryFeeMinor: string;
  totalMinor: string;
};

/**
 * Commercial terms the customer confirmed in the UI before submit.
 * Server re-prices authoritatively and rejects create on mismatch (409 QuoteMismatch).
 */
export type OrderConfirmedQuoteLine = {
  productId: string;
  variantId: string;
  quantity: number;
  optionValueIds?: string[];
  /** Must echo the server-returned shade, else two shades of one variety collide here. */
  decorShade?: { valueId: string; shadeId: string };
  /** Variant unit after promo, excluding options. */
  unitPriceMinor: string;
  optionsTotalMinor: string;
  lineTotalMinor: string;
};

export type OrderConfirmedQuote = {
  fulfillmentType: FulfillmentType;
  items: OrderConfirmedQuoteLine[];
  subtotalMinor: string;
  deliveryFeeMinor: string;
  totalMinor: string;
};

/** Structured 409 body when confirmed quote ≠ fresh server pricing. */
export type OrderQuoteMismatchError = {
  statusCode: 409;
  error: 'QuoteMismatch';
  message: string;
  current: CheckoutValidateResponse;
};

export type CreateOrderRequest = {
  idempotencyKey: string;
  items: CheckoutCartLineInput[];
  fulfillmentType: FulfillmentType;
  purchaserName: string;
  purchaserPhone: string;
  recipientName?: string | null;
  recipientPhone?: string | null;
  surprise?: boolean;
  addressKnown?: boolean;
  deliveryAddress?: string | null;
  addressDetails?: string | null;
  fulfillmentDate: string;
  timeWindowId: string;
  cardMessage?: string | null;
  anonymousCard?: boolean;
  customerComment?: string | null;
  /**
   * Defaults to CASH_ON_DELIVERY when omitted (legacy clients).
   * CARD_ONLINE reserved — rejecting until a provider is configured.
   */
  paymentMethod?: PaymentMethod;
  /** Required: totals/lines the buyer confirmed; must match fresh server quote. */
  confirmedQuote: OrderConfirmedQuote;
};

export type OrderItemPublicDto = {
  id: string;
  productName: string;
  productSlug: string;
  /** ERP article at order time; null on legacy / unlinked products. */
  productErpSku?: string | null;
  variantName: string;
  primaryImageUrl: string | null;
  quantity: number;
  /** Variant unit after promo, excluding options (immutable historical meaning). */
  unitPriceMinor: string;
  /** Pre-option variant unit on option-era rows; null on legacy. */
  baseUnitPriceMinor?: string | null;
  /** Option surcharges for the line; 0 / omitted on legacy. */
  optionsTotalMinor?: string;
  optionsSnapshot?: CheckoutOptionSnapshotDto[] | null;
  /** Authoritative charged total for the line. */
  lineTotalMinor: string;
  currency: 'BYN';
};

export type OrderCreatedResponse = {
  orderNumber: string;
  status: OrderStatus;
  /**
   * Raw tracking token — returned only on the first successful create.
   * Idempotent replays set this to null (token is never stored).
   */
  trackingToken: string | null;
  trackingPath: string | null;
  /** True when this response is an idempotent replay of a prior create. */
  replayed: boolean;
  totalMinor: string;
  currency: 'BYN';
  fulfillmentType: FulfillmentType;
  fulfillmentDate: string;
  timeWindowLabel: string;
};

export type OrderTrackingDto = {
  orderNumber: string;
  status: OrderStatus;
  /** Customer-facing status label in Russian. */
  statusLabel: string;
  fulfillmentType: FulfillmentType;
  fulfillmentDate: string;
  timeWindowLabel: string;
  items: OrderItemPublicDto[];
  subtotalMinor: string;
  deliveryFeeMinor: string;
  totalMinor: string;
  currency: 'BYN';
  /** Privacy-aware summaries (phones masked). */
  recipientSummary: string | null;
  deliverySummary: string | null;
  pickupSummary: string | null;
  hasCardMessage: boolean;
  anonymousCard: boolean;
  createdAt: string;
};

export type OrderEventDto = {
  id: string;
  type: OrderEventType;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus | null;
  message: string | null;
  createdAt: string;
};

export type OrderAdminListItemDto = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  fulfillmentDate: string;
  timeWindowLabel: string;
  timeWindowStartMinutes: number;
  purchaserName: string;
  purchaserPhoneE164: string;
  recipientName: string | null;
  totalMinor: string;
  currency: 'BYN';
  createdAt: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  erpSyncStatus: ErpSyncStatus;
  telegramNotifyStatus: TelegramNotifyStatus;
};

export type IntegrationDeliveryAttemptDto = {
  id: string;
  channel: IntegrationChannel;
  outboxEventId: string | null;
  attemptNumber: number;
  outcome: IntegrationAttemptOutcome;
  remoteReference: string | null;
  errorCode: string | null;
  errorSanitized: string | null;
  nextAttemptAt: string | null;
  /** Safe meta only (kind, orderNumber). */
  meta: Record<string, unknown> | null;
  createdAt: string;
};

export type OrderAdminDetailDto = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  purchaserName: string;
  purchaserPhoneE164: string;
  recipientName: string | null;
  recipientPhoneE164: string | null;
  surprise: boolean;
  addressKnown: boolean;
  deliveryAddress: string | null;
  addressDetails: string | null;
  fulfillmentDate: string;
  timeWindowId: string;
  timeWindowLabel: string;
  timeWindowStartMinutes: number;
  timeWindowEndMinutes: number;
  cardMessage: string | null;
  anonymousCard: boolean;
  customerComment: string | null;
  currency: 'BYN';
  subtotalMinor: string;
  deliveryFeeMinor: string;
  totalMinor: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paidAt: string | null;
  paymentProvider: string | null;
  paymentExternalId: string | null;
  erpSyncStatus: ErpSyncStatus;
  erpRemoteReference: string | null;
  telegramNotifyStatus: TelegramNotifyStatus;
  cancellationReason: string | null;
  cancelledAt: string | null;
  confirmedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemPublicDto[];
  events: OrderEventDto[];
  deliveryAttempts: IntegrationDeliveryAttemptDto[];
  /** Kept for API compat; primary admin UX no longer drives operational transitions. */
  allowedTransitions: OrderStatus[];
  canRetryErp: boolean;
  canRetryTelegram: boolean;
};

export type AdminOrderListQuery = {
  status?: OrderStatus;
  fulfillmentType?: FulfillmentType;
  paymentStatus?: PaymentStatus;
  erpSyncStatus?: ErpSyncStatus;
  telegramNotifyStatus?: TelegramNotifyStatus;
  /** YYYY-MM-DD or presets handled by API: today | tomorrow | all */
  date?: string;
  q?: string;
  page?: number;
  pageSize?: number;
};

export type AdminOrdersSummaryDto = {
  total: number;
  awaitingErp: number;
  erpErrors: number;
  telegramErrors: number;
  awaitingPayment: number;
};

export type TransitionOrderRequest = {
  toStatus: OrderStatus;
};

export type CancelOrderRequest = {
  reason: string;
};

/** Special slot: customer asks manager to pick a time (incl. outside 09:00–21:00). */
export const MANAGER_TIME_WINDOW_ID = 'tw-manager';

/** Shop working hours for fulfillment slots (Europe/Minsk). */
export const FULFILLMENT_OPEN_HOUR = 9;
export const FULFILLMENT_CLOSE_HOUR = 21;
/** Nearest regular slot must start at least this many minutes from now. */
export const FULFILLMENT_MIN_LEAD_MINUTES = 60;
export const FULFILLMENT_MAX_ADVANCE_DAYS = 14;

export function isManagerTimeWindowId(id: string): boolean {
  return id === MANAGER_TIME_WINDOW_ID;
}

/**
 * Fixed hourly windows 09:00–21:00 plus a manager-agree option.
 * Slot `tw-HH` covers HH:00–(HH+1):00 (end exclusive in minutes).
 */
export function defaultTimeWindows(): TimeWindowDto[] {
  const hourly: TimeWindowDto[] = [];
  for (let hour = FULFILLMENT_OPEN_HOUR; hour < FULFILLMENT_CLOSE_HOUR; hour += 1) {
    const startMinutes = hour * 60;
    const endMinutes = (hour + 1) * 60;
    const hh = String(hour).padStart(2, '0');
    const hhNext = String(hour + 1).padStart(2, '0');
    hourly.push({
      id: `tw-${hh}`,
      label: `${hh}:00–${hhNext}:00`,
      startMinutes,
      endMinutes,
      active: true,
      sortOrder: hour * 10,
      appliesTo: 'BOTH',
    });
  }
  hourly.push({
    id: MANAGER_TIME_WINDOW_ID,
    label: 'Согласовать с менеджером',
    startMinutes: 0,
    endMinutes: 24 * 60,
    active: true,
    sortOrder: 10_000,
    appliesTo: 'BOTH',
  });
  return hourly;
}

/** Customer-facing Russian labels for order status. */
export function orderStatusLabel(status: OrderStatus): string {
  switch (status) {
    case 'RECEIVED':
      return 'Заказ получен';
    case 'CONFIRMED':
      return 'Заказ подтверждён';
    case 'PREPARING':
      return 'Собираем букет';
    case 'READY':
      return 'Готов';
    case 'DELIVERING':
      return 'В доставке';
    case 'COMPLETED':
      return 'Выполнен';
    case 'CANCELLED':
      return 'Отменён';
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

/**
 * Allowed status transitions.
 * CANCELLED is reachable from any non-terminal except COMPLETED.
 */
export function allowedOrderTransitions(
  status: OrderStatus,
  fulfillmentType: FulfillmentType,
): OrderStatus[] {
  if (status === 'COMPLETED' || status === 'CANCELLED') return [];

  const next: OrderStatus[] = [];
  switch (status) {
    case 'RECEIVED':
      next.push('CONFIRMED');
      break;
    case 'CONFIRMED':
      next.push('PREPARING');
      break;
    case 'PREPARING':
      next.push('READY');
      break;
    case 'READY':
      if (fulfillmentType === 'DELIVERY') next.push('DELIVERING');
      else next.push('COMPLETED');
      break;
    case 'DELIVERING':
      next.push('COMPLETED');
      break;
    default:
      break;
  }
  next.push('CANCELLED');
  return next;
}

export function isOrderTransitionAllowed(
  from: OrderStatus,
  to: OrderStatus,
  fulfillmentType: FulfillmentType,
): boolean {
  return allowedOrderTransitions(from, fulfillmentType).includes(to);
}
