import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  allowedOrderTransitions,
  defaultPaymentForMethod,
  isOrderTransitionAllowed,
  orderStatusLabel,
  type AdminOrdersSummaryDto,
  type CheckoutCartLineInput,
  type CheckoutValidateRequest,
  type CheckoutValidatedLineDto,
  type CheckoutValidateResponse,
  type CreateOrderRequest,
  type ErpSyncStatus,
  type FulfillmentType,
  type IntegrationDeliveryAttemptDto,
  type OrderAdminDetailDto,
  type OrderAdminListItemDto,
  type OrderCreatedResponse,
  type OrderEventDto,
  type OrderItemPublicDto,
  type OrderQuoteMismatchError,
  type OrderStatus,
  type OrderTrackingDto,
  type PaymentMethod,
  type PaymentStatus,
  type ProductKind,
  type TelegramNotifyStatus,
  isManagerTimeWindowId,
  normalizeShadeHex,
} from '@bouquet-one/contracts';
import type { OrderEventType, Prisma } from '@bouquet-one/database';
import { createHash, randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { toPromotionRow, type ProductWithRelations } from '../catalog/catalog.mapper';
import { lockProductRows } from '../catalog/product-lock.util';
import { ProductsRepository } from '../catalog/products.repository';
import { PackagingAddonsService } from '../catalog/packaging-addons.service';
import {
  withDirectoryDecorationRows,
  type RoseDecorationDefaults,
} from '../catalog/rose-decoration.util';
import {
  effectiveVariantPriceMinor,
  isPromotionEffective,
} from '../catalog/promotion.util';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../database/prisma.service';
import { OutboxRepository } from '../integration/outbox.repository';
import { buildStorefrontOrderCreatedV1 } from '../integration/payload';
import { MediaService } from '../media/media.service';
import {
  businessDateString,
  formatOrderNumber,
  isTimeWindowSelectable,
} from './business-time.util';
import { resolvePricedOptions, type OptionValueRow } from '../catalog/product-options.util';
import {
  confirmedQuoteMatches,
  validateCartLines,
  type ValidatedCartLine,
  type VariantPriceSource,
} from './cart-validation';
import { FulfillmentSettingsService } from './fulfillment-settings.service';
import { maskPhoneE164, normalizeByPhone } from './phone.util';
import {
  encryptRecoveryPayload,
  decryptRecoveryPayload,
  ORDER_RECOVERY_KEY_VERSION,
  RecoveryCryptoError,
} from './recovery-crypto.util';
import {
  generateTrackingToken,
  hashTrackingToken,
  isWellFormedTrackingToken,
} from './tracking-token.util';

const OUTBOX_ORDER_CREATED = 'ORDER_CREATED';
const OUTBOX_SCHEMA_VERSION = 1;
/** Idempotency scope for POST /orders — must stay stable. */
export const ORDERS_CREATE_IDEMPOTENCY_SCOPE = 'orders.create';

function statusToEventType(to: OrderStatus): OrderEventType {
  switch (to) {
    case 'CONFIRMED':
      return 'ORDER_CONFIRMED';
    case 'PREPARING':
      return 'ORDER_PREPARING';
    case 'READY':
      return 'ORDER_READY';
    case 'DELIVERING':
      return 'ORDER_OUT_FOR_DELIVERY';
    case 'COMPLETED':
      return 'ORDER_COMPLETED';
    case 'CANCELLED':
      return 'ORDER_CANCELLED';
    default:
      return 'ORDER_CREATED';
  }
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsRepository,
    private readonly media: MediaService,
    private readonly fulfillment: FulfillmentSettingsService,
    private readonly audit: AuditService,
    private readonly appConfig: AppConfigService,
    private readonly outbox: OutboxRepository,
    private readonly packagingAddons: PackagingAddonsService,
  ) {}

  private primaryImageUrl(product: {
    media: Array<{
      isPrimary: boolean;
      sortOrder: number;
      mediaAsset: { storageKey: string };
    }>;
  }): string | null {
    const primary =
      product.media.find((m) => m.isPrimary) ??
      [...product.media].sort((a, b) => a.sortOrder - b.sortOrder)[0];
    return primary ? this.media.getPublicUrl(primary.mediaAsset.storageKey) : null;
  }

  /**
   * Resolver snapshots server-side pricing for a fixed `now`, so promotion
   * effectiveness cannot drift between validation and order creation.
   * `createOrder` builds this again inside the transaction, after product locks.
   */
  private resolverFromLoaded(loaded: ProductWithRelations[], now: Date) {
    const byId = new Map(loaded.map((product) => [product.id, product]));

    return (productId: string, variantId: string): VariantPriceSource | null => {
      const product = byId.get(productId);
      if (!product) return null;
      const variant = product.variants.find((v) => v.id === variantId) ?? null;
      const promotion = toPromotionRow(product);
      const promotionApplies = isPromotionEffective(promotion, now);
      return {
        product: {
          id: product.id,
          name: product.name,
          slug: product.slug,
          erpSku: product.erpSku ?? null,
          lifecycle: product.lifecycle,
          availability: product.availability,
          currency: product.currency,
          productKind: product.productKind,
          publishAt: product.publishAt,
          publishedAt: product.publishedAt,
          unpublishAt: product.unpublishAt,
          primaryImageUrl: this.primaryImageUrl(product),
        },
        variant: variant
          ? {
              id: variant.id,
              name: variant.name,
              status: variant.status,
              priceMinor: variant.priceMinor,
              effectivePriceMinor: effectiveVariantPriceMinor(variant, promotion, now),
              promotionType: promotionApplies ? (promotion?.type ?? null) : null,
            }
          : null,
      };
    };
  }

  private async buildResolver(lines: CheckoutCartLineInput[], now: Date) {
    const productIds = [...new Set(lines.map((l) => l.productId))];
    const loaded = (await Promise.all(productIds.map((id) => this.products.findById(id)))).filter(
      (product): product is ProductWithRelations => product !== null,
    );
    return {
      resolve: this.resolverFromLoaded(loaded, now),
      resolveOptions: this.optionsResolverFromLoaded(
        loaded,
        await this.packagingAddons.decorationDefaults(),
      ),
    };
  }

  private optionsResolverFromLoaded(
    loaded: ProductWithRelations[],
    decoration: RoseDecorationDefaults,
  ) {
    const valuesByProduct = new Map<string, OptionValueRow[]>();
    const kindByProduct = new Map<string, ProductKind>();
    for (const product of loaded) {
      kindByProduct.set(product.id, product.productKind);
      const rows: OptionValueRow[] = [];
      for (const group of product.optionGroups ?? []) {
        for (const value of group.values) {
          const pricingMode = value.addon?.pricingMode ?? 'FIXED';
          rows.push({
            id: value.id,
            name: value.name,
            erpSku: value.erpSku ?? null,
            surchargeMinor: value.surchargeMinor,
            pricingMode,
            tiers:
              pricingMode === 'TIERED'
                ? (value.addon?.priceTiers ?? []).map((tier) => ({
                    id: tier.id,
                    maxBaseMinor: tier.maxBaseMinor?.toString() ?? null,
                    surchargeMinor: tier.surchargeMinor.toString(),
                    sortOrder: tier.sortOrder,
                  }))
                : [],
            chargeMode: value.chargeMode,
            active: value.active,
            addonKind: value.addon?.kind ?? null,
            shades: (value.addon?.shades ?? []).map((shade) => ({
              id: shade.id,
              name: shade.name,
              hex: normalizeShadeHex(shade.hex),
              system: shade.system,
              active: shade.active,
              sortOrder: shade.sortOrder,
            })),
            group: {
              id: group.id,
              name: group.name,
              productId: group.productId,
              selection: group.selection,
              required: group.required,
            },
            variantPrices: value.variantPrices.map((row) => ({
              variantId: row.variantId,
              surchargeMinor: row.surchargeMinor,
            })),
          });
        }
      }
      valuesByProduct.set(product.id, withDirectoryDecorationRows(rows, product, decoration));
    }
    return (
      productId: string,
      variantId: string,
      optionValueIds: string[] | undefined,
      baseLineMinor: bigint,
      ctx?: { productKind?: ProductKind; decorShade?: { valueId: string; shadeId: string } | null },
    ) =>
      resolvePricedOptions({
        productId,
        variantId,
        optionValueIds,
        values: valuesByProduct.get(productId) ?? [],
        baseLineMinor,
        productKind: ctx?.productKind ?? kindByProduct.get(productId),
        decorShade: ctx?.decorShade ?? null,
      });
  }

  private async loadLockedProducts(
    tx: Prisma.TransactionClient,
    productIds: readonly string[],
  ): Promise<ProductWithRelations[]> {
    const locked = await lockProductRows(tx, productIds);
    const lockedSet = new Set(locked);
    const loaded: ProductWithRelations[] = [];
    for (const productId of [...new Set(productIds)].sort()) {
      if (!lockedSet.has(productId)) continue;
      const product = await this.products.findById(productId, tx);
      if (product) loaded.push(product);
    }
    return loaded;
  }

  async validateCart(dto: CheckoutValidateRequest): Promise<CheckoutValidateResponse> {
    const now = new Date();
    const settings = await this.fulfillment.getOrCreate();
    const { resolve, resolveOptions } = await this.buildResolver(dto.items, now);
    const prior = new Map<string, bigint>();
    for (const p of dto.priorUnitPrices ?? []) {
      try {
        prior.set(p.variantId, BigInt(p.unitPriceMinor));
      } catch {
        /* ignore bad prior */
      }
    }
    const result = validateCartLines({
      lines: dto.items,
      resolve,
      resolveOptions,
      priorUnitPrices: prior,
      now,
    });
    const chargeDelivery =
      dto.fulfillmentType === 'PICKUP'
        ? false
        : dto.fulfillmentType === 'DELIVERY'
          ? true
          : true; // legacy clients without fulfillmentType still see delivery fee
    const deliveryFee =
      result.ok && result.items.length > 0 && chargeDelivery ? settings.deliveryFeeMinor : 0n;
    return {
      ok: result.ok,
      currency: 'BYN',
      items: result.items.map(toPublicValidatedLine),
      issues: result.issues,
      subtotalMinor: result.subtotalMinor.toString(),
      deliveryFeeMinor: deliveryFee.toString(),
      totalMinor: (result.subtotalMinor + deliveryFee).toString(),
    };
  }

  async createOrder(
    dto: CreateOrderRequest,
    meta?: { requestId?: string },
  ): Promise<OrderCreatedResponse> {
    const idempotencyKey = dto.idempotencyKey?.trim();
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
      throw new BadRequestException('idempotencyKey is required (8–128 chars)');
    }

    const requestHash = hashCreateOrderPayload(dto);

    const paymentMethod: PaymentMethod =
      dto.paymentMethod === 'CARD_ONLINE' ? 'CARD_ONLINE' : 'CASH_ON_DELIVERY';
    if (paymentMethod === 'CARD_ONLINE') {
      throw new BadRequestException(
        'Онлайн-оплата картой пока недоступна. Выберите оплату наличными при получении.',
      );
    }
    const paymentDefaults = defaultPaymentForMethod(paymentMethod);

    const existing = await this.prisma.client.order.findUnique({
      where: { idempotencyKey },
    });
    if (existing) {
      return this.replayOrConflict(existing, dto);
    }

    const purchaserPhone = normalizeByPhone(dto.purchaserPhone);
    if (!purchaserPhone) {
      throw new BadRequestException('Некорректный телефон заказчика');
    }
    const purchaserName = dto.purchaserName?.trim();
    if (!purchaserName || purchaserName.length < 2) {
      throw new BadRequestException('Укажите имя заказчика');
    }

    if (dto.fulfillmentType !== 'DELIVERY' && dto.fulfillmentType !== 'PICKUP') {
      throw new BadRequestException('Invalid fulfillmentType');
    }

    const settings = await this.fulfillment.getPublic();
    if (dto.fulfillmentType === 'DELIVERY' && !settings.deliveryEnabled) {
      throw new BadRequestException('Доставка сейчас недоступна');
    }
    if (dto.fulfillmentType === 'PICKUP' && !settings.pickupEnabled) {
      throw new BadRequestException('Самовывоз сейчас недоступен');
    }

    const windows = settings.timeWindows;
    const window = windows.find((w) => w.id === dto.timeWindowId && w.active);
    if (!window) {
      throw new BadRequestException('Выберите доступный интервал времени');
    }
    const applies =
      window.appliesTo === 'BOTH' ||
      window.appliesTo === dto.fulfillmentType ||
      (window.appliesTo === 'DELIVERY' && dto.fulfillmentType === 'DELIVERY') ||
      (window.appliesTo === 'PICKUP' && dto.fulfillmentType === 'PICKUP');
    if (!applies) {
      throw new BadRequestException('Интервал недоступен для выбранного способа получения');
    }

    const tz = this.appConfig.businessTimezone;
    const now = new Date();
    if (
      !isTimeWindowSelectable({
        fulfillmentDate: dto.fulfillmentDate,
        windowStartMinutes: window.startMinutes,
        now,
        minLeadTimeMinutes: settings.minLeadTimeMinutes,
        maxAdvanceDays: settings.maxAdvanceDays,
        timeZone: tz,
        skipLeadTime: isManagerTimeWindowId(window.id),
      })
    ) {
      throw new BadRequestException('Выбранные дата или время недоступны');
    }

    let recipientName: string | null = null;
    let recipientPhone: string | null = null;
    let addressKnown = true;
    let deliveryAddress: string | null = null;
    let addressDetails: string | null = null;
    const surprise = Boolean(dto.surprise);

    if (dto.fulfillmentType === 'DELIVERY') {
      recipientName = (dto.recipientName ?? '').trim() || null;
      recipientPhone = dto.recipientPhone?.trim() ? normalizeByPhone(dto.recipientPhone) : null;
      if (recipientName && recipientName.length < 2) {
        throw new BadRequestException('Укажите имя получателя');
      }
      if (dto.recipientPhone?.trim() && !recipientPhone) {
        throw new BadRequestException('Некорректный телефон получателя');
      }
      addressKnown = dto.addressKnown !== false;
      if (addressKnown) {
        deliveryAddress = (dto.deliveryAddress ?? '').trim() || null;
        if (!deliveryAddress || deliveryAddress.length < 5) {
          throw new BadRequestException('Укажите адрес доставки');
        }
      } else {
        deliveryAddress = null;
      }
      addressDetails = (dto.addressDetails ?? '').trim() || null;
    }

    const cardMessage = (dto.cardMessage ?? '').trim() || null;
    if (cardMessage && cardMessage.length > 500) {
      throw new BadRequestException('Текст открытки слишком длинный');
    }
    const customerComment = (dto.customerComment ?? '').trim() || null;
    if (customerComment && customerComment.length > 1000) {
      throw new BadRequestException('Комментарий слишком длинный');
    }
    const anonymousCard = Boolean(dto.anonymousCard);

    if (!dto.confirmedQuote) {
      throw new BadRequestException('confirmedQuote is required');
    }
    if (dto.confirmedQuote.fulfillmentType !== dto.fulfillmentType) {
      throw new BadRequestException('confirmedQuote.fulfillmentType must match fulfillmentType');
    }

    const built = await this.buildResolver(dto.items, now);
    const priced = validateCartLines({
      lines: dto.items,
      resolve: built.resolve,
      resolveOptions: built.resolveOptions,
      now,
    });
    if (!priced.ok) {
      throw new BadRequestException({
        message: 'Корзина содержит недоступные товары',
        error: 'CartValidationFailed',
        issues: priced.issues.filter((i) => i.code !== 'PRICE_CHANGED'),
      });
    }

    const deliveryFee =
      dto.fulfillmentType === 'DELIVERY' ? BigInt(settings.deliveryFeeMinor) : 0n;
    const trackingToken = generateTrackingToken();
    const trackingTokenHash = hashTrackingToken(trackingToken);
    const businessDate = businessDateString(now, tz);
    // Read the decoration directory before opening the transaction. It is not a stock row, so
    // awaiting it between the product locks and the write would only lengthen how long those rows
    // stay locked. The price that gets charged is the one resolved here and snapshotted per line.
    const decoration = await this.packagingAddons.decorationDefaults();

    try {
      const order = await this.prisma.client.$transaction(async (tx) => {
        // Re-check idempotency inside transaction (concurrent submissions)
        const raced = await tx.order.findUnique({ where: { idempotencyKey } });
        if (raced) {
          return { kind: 'replay' as const, order: raced };
        }

        // Product locks before the order-number sequence. Delete locks the same
        // product row and only then recounts order items, so one of the two
        // transactions waits and then observes the other's commit.
        const productIds = [...new Set(dto.items.map((item) => item.productId))];
        const loaded = await this.loadLockedProducts(tx, productIds);
        const fresh = validateCartLines({
          lines: dto.items,
          resolve: this.resolverFromLoaded(loaded, now),
          resolveOptions: this.optionsResolverFromLoaded(loaded, decoration),
          now,
        });
        if (!fresh.ok) {
          throw new BadRequestException({
            message: 'Корзина содержит недоступные товары',
            error: 'CartValidationFailed',
            issues: fresh.issues.filter((issue) => issue.code !== 'PRICE_CHANGED'),
          });
        }
        const freshTotal = fresh.subtotalMinor + deliveryFee;

        // Bind create to the totals the buyer confirmed (same locked pricing as persist).
        if (
          !confirmedQuoteMatches({
            confirmed: dto.confirmedQuote,
            lines: dto.items,
            fulfillmentType: dto.fulfillmentType,
            pricedItems: fresh.items,
            subtotalMinor: fresh.subtotalMinor,
            deliveryFeeMinor: deliveryFee,
            totalMinor: freshTotal,
          })
        ) {
          const current: CheckoutValidateResponse = {
            ok: true,
            currency: 'BYN',
            items: fresh.items.map(toPublicValidatedLine),
            issues: fresh.issues,
            subtotalMinor: fresh.subtotalMinor.toString(),
            deliveryFeeMinor: deliveryFee.toString(),
            totalMinor: freshTotal.toString(),
          };
          const body: OrderQuoteMismatchError = {
            statusCode: 409,
            error: 'QuoteMismatch',
            message:
              'Сумма или условия заказа изменились. Проверьте итог и подтвердите снова.',
            current,
          };
          throw new HttpException(body, HttpStatus.CONFLICT);
        }

        // Allocate order number — row lock via upsert + update
        await tx.orderNumberSequence.upsert({
          where: { businessDate },
          create: { businessDate, lastValue: 0 },
          update: {},
        });
        const seqRows = await tx.$queryRaw<Array<{ last_value: number }>>`
          UPDATE order_number_sequences
          SET last_value = last_value + 1
          WHERE business_date = ${businessDate}
          RETURNING last_value
        `;
        const seq = seqRows[0]?.last_value;
        if (!seq) throw new Error('Failed to allocate order number');
        const orderNumber = formatOrderNumber(businessDate, seq);

        const created = await tx.order.create({
          data: {
            orderNumber,
            trackingTokenHash,
            idempotencyKey,
            status: 'RECEIVED',
            fulfillmentType: dto.fulfillmentType,
            purchaserName,
            purchaserPhoneE164: purchaserPhone,
            recipientName,
            recipientPhoneE164: recipientPhone,
            surprise,
            addressKnown,
            deliveryAddress,
            addressDetails,
            fulfillmentDate: dto.fulfillmentDate,
            timeWindowId: window.id,
            timeWindowLabel: window.label,
            timeWindowStartMinutes: window.startMinutes,
            timeWindowEndMinutes: window.endMinutes,
            cardMessage,
            anonymousCard,
            customerComment,
            currency: 'BYN',
            subtotalMinor: fresh.subtotalMinor,
            deliveryFeeMinor: deliveryFee,
            totalMinor: freshTotal,
            paymentMethod: paymentDefaults.paymentMethod,
            paymentStatus: paymentDefaults.paymentStatus,
            erpSyncStatus: 'PENDING',
            telegramNotifyStatus: 'PENDING',
            items: {
              create: fresh.items.map((item, index) => ({
                sortOrder: index,
                productId: item.productId,
                variantId: item.variantId,
                productName: item.productName,
                productSlug: item.productSlug,
                productErpSku: item.productErpSku ?? null,
                variantName: item.variantName,
                primaryImageUrl: item.primaryImageUrl,
                unitPriceMinor: BigInt(item.unitPriceMinor),
                originalUnitPriceMinor:
                  item.originalUnitPriceMinor === null
                    ? null
                    : BigInt(item.originalUnitPriceMinor),
                promotionType: item.promotionType,
                baseUnitPriceMinor: BigInt(item.baseUnitPriceMinor),
                optionsTotalMinor: BigInt(item.optionsTotalMinor),
                optionsSnapshot: item.optionsSnapshot as unknown as Prisma.InputJsonValue,
                quantity: item.quantity,
                lineTotalMinor: BigInt(item.lineTotalMinor),
                currency: 'BYN',
              })),
            },
            events: {
              create: {
                type: 'ORDER_CREATED',
                fromStatus: null,
                toStatus: 'RECEIVED',
                message: 'Заказ создан',
                requestId: meta?.requestId ?? null,
              },
            },
          },
        });

        const eventId = randomUUID();
        await tx.outboxEvent.create({
          data: {
            id: eventId,
            eventType: OUTBOX_ORDER_CREATED,
            aggregateType: 'Order',
            aggregateId: created.id,
            schemaVersion: OUTBOX_SCHEMA_VERSION,
            payload: buildStorefrontOrderCreatedV1({
              eventId,
              order: created,
              items: fresh.items.map((item) => ({
                productId: item.productId,
                variantId: item.variantId,
                productName: item.productName,
                productSlug: item.productSlug,
                productErpSku: item.productErpSku ?? null,
                variantName: item.variantName,
                quantity: item.quantity,
                unitPriceMinor: item.unitPriceMinor,
                originalUnitPriceMinor: item.originalUnitPriceMinor,
                promotionType: item.promotionType,
                baseUnitPriceMinor: item.baseUnitPriceMinor,
                optionsTotalMinor: item.optionsTotalMinor,
                optionsSnapshot: item.optionsSnapshot,
                lineTotalMinor: item.lineTotalMinor,
                currency: 'BYN',
              })),
            }) as unknown as Prisma.InputJsonValue,
            status: 'PENDING',
            availableAt: new Date(),
          },
        });

        const recoveryBlob = encryptRecoveryPayload(
          {
            trackingToken,
            orderId: created.id,
            orderNumber: created.orderNumber,
          },
          this.appConfig.orderRecoveryEncryptionKey,
        );
        const expiresAt = new Date(
          Date.now() + this.appConfig.orderRecoveryTtlHours * 60 * 60 * 1000,
        );
        await tx.idempotencyRecord.create({
          data: {
            scope: ORDERS_CREATE_IDEMPOTENCY_SCOPE,
            idempotencyKey,
            requestHash,
            resourceType: 'Order',
            resourceId: created.id,
            encryptedRecoveryPayload: new Uint8Array(recoveryBlob),
            encryptionKeyVersion: ORDER_RECOVERY_KEY_VERSION,
            expiresAt,
          },
        });

        return { kind: 'created' as const, order: created };
      }, { timeout: 15_000 });

      if (order.kind === 'replay') {
        return this.replayOrConflict(order.order, dto);
      }

      return {
        orderNumber: order.order.orderNumber,
        status: order.order.status,
        trackingToken,
        trackingPath: `/order/${trackingToken}`,
        replayed: false,
        totalMinor: order.order.totalMinor.toString(),
        currency: 'BYN',
        fulfillmentType: order.order.fulfillmentType,
        fulfillmentDate: order.order.fulfillmentDate,
        timeWindowLabel: order.order.timeWindowLabel,
      };
    } catch (error) {
      // Unique violation on idempotency_key / tracking / order_number
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        (error as { code?: string }).code === 'P2002'
      ) {
        const again = await this.prisma.client.order.findUnique({
          where: { idempotencyKey },
        });
        if (again) return this.replayOrConflict(again, dto);
      }
      throw error;
    }
  }

  private async replayOrConflict(
    existing: {
      id: string;
      orderNumber: string;
      status: OrderStatus;
      fulfillmentType: FulfillmentType;
      fulfillmentDate: string;
      timeWindowLabel: string;
      totalMinor: bigint;
      idempotencyKey: string;
    },
    dto: CreateOrderRequest,
  ): Promise<OrderCreatedResponse> {
    const record = await this.prisma.client.idempotencyRecord.findUnique({
      where: {
        scope_idempotencyKey: {
          scope: ORDERS_CREATE_IDEMPOTENCY_SCOPE,
          idempotencyKey: existing.idempotencyKey,
        },
      },
    });

    if (record) {
      if (!idempotencyHashesMatch(record.requestHash, dto)) {
        throw new ConflictException('Idempotency key reused with a different payload');
      }
    } else {
      // Legacy orders created before IdempotencyRecord: cannot verify payload or recover token.
      // Do not invent a token — return replay without recovery material.
      return this.toReplayResponse(existing, null);
    }

    const now = new Date();
    if (record.expiresAt.getTime() <= now.getTime()) {
      // Recovery window expired — same order, no tracking token disclosure.
      return this.toReplayResponse(existing, null);
    }

    try {
      const recovered = decryptRecoveryPayload(
        Buffer.from(record.encryptedRecoveryPayload),
        this.appConfig.orderRecoveryEncryptionKey,
      );
      if (recovered.orderId !== existing.id) {
        return this.toReplayResponse(existing, null);
      }
      return this.toReplayResponse(existing, recovered.trackingToken);
    } catch (error) {
      if (error instanceof RecoveryCryptoError) {
        // Tampered/wrong key — fail closed without leaking; still confirm same order identity.
        return this.toReplayResponse(existing, null);
      }
      throw error;
    }
  }

  private toReplayResponse(
    existing: {
      id: string;
      orderNumber: string;
      status: OrderStatus;
      fulfillmentType: FulfillmentType;
      fulfillmentDate: string;
      timeWindowLabel: string;
      totalMinor: bigint;
    },
    trackingToken: string | null,
  ): OrderCreatedResponse {
    return {
      orderNumber: existing.orderNumber,
      status: existing.status,
      trackingToken,
      trackingPath: trackingToken ? `/order/${trackingToken}` : null,
      replayed: true,
      totalMinor: existing.totalMinor.toString(),
      currency: 'BYN',
      fulfillmentType: existing.fulfillmentType,
      fulfillmentDate: existing.fulfillmentDate,
      timeWindowLabel: existing.timeWindowLabel,
    };
  }

  async trackByToken(rawToken: string): Promise<OrderTrackingDto> {
    if (!isWellFormedTrackingToken(rawToken)) throw new NotFoundException();
    const hash = hashTrackingToken(rawToken);
    const order = await this.prisma.client.order.findUnique({
      where: { trackingTokenHash: hash },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!order) throw new NotFoundException();

    const store = await this.prisma.client.storefrontSettings.findUnique({
      where: { id: 1 },
    });

    let recipientSummary: string | null = null;
    let deliverySummary: string | null = null;
    let pickupSummary: string | null = null;

    if (order.fulfillmentType === 'DELIVERY') {
      recipientSummary = order.recipientName
        ? `${order.recipientName}, ${maskPhoneE164(order.recipientPhoneE164 ?? '')}`
        : null;
      if (order.addressKnown && order.deliveryAddress) {
        deliverySummary = order.deliveryAddress;
      } else if (!order.addressKnown) {
        deliverySummary = 'Адрес уточняется';
      }
    } else {
      pickupSummary = store?.address ?? 'Самовывоз — адрес магазина';
    }

    return {
      orderNumber: order.orderNumber,
      status: order.status,
      statusLabel: orderStatusLabel(order.status),
      fulfillmentType: order.fulfillmentType,
      fulfillmentDate: order.fulfillmentDate,
      timeWindowLabel: order.timeWindowLabel,
      items: order.items.map(mapTrackingItem),
      subtotalMinor: order.subtotalMinor.toString(),
      deliveryFeeMinor: order.deliveryFeeMinor.toString(),
      totalMinor: order.totalMinor.toString(),
      currency: 'BYN',
      recipientSummary,
      deliverySummary,
      pickupSummary,
      hasCardMessage: Boolean(order.cardMessage),
      anonymousCard: order.anonymousCard,
      createdAt: order.createdAt.toISOString(),
    };
  }

  async summaryAdmin(query: {
    date?: string;
  }): Promise<AdminOrdersSummaryDto> {
    const where = this.adminDateWhere(query.date);
    const [total, awaitingErp, erpErrors, telegramErrors, awaitingPayment] =
      await Promise.all([
        this.prisma.client.order.count({ where }),
        this.prisma.client.order.count({
          where: { ...where, erpSyncStatus: { in: ['PENDING', 'RETRYING'] } },
        }),
        this.prisma.client.order.count({ where: { ...where, erpSyncStatus: 'FAILED' } }),
        this.prisma.client.order.count({
          where: { ...where, telegramNotifyStatus: 'FAILED' },
        }),
        this.prisma.client.order.count({
          where: { ...where, paymentStatus: 'AWAITING_PAYMENT' },
        }),
      ]);
    return { total, awaitingErp, erpErrors, telegramErrors, awaitingPayment };
  }

  private adminDateWhere(date?: string): Prisma.OrderWhereInput {
    const where: Prisma.OrderWhereInput = {};
    const tz = this.appConfig.businessTimezone;
    const today = businessDateString(new Date(), tz);
    if (date === 'today' || date === undefined) {
      where.fulfillmentDate = today;
    } else if (date === 'tomorrow') {
      const [y, m, d] = today.split('-').map(Number);
      const t = new Date(Date.UTC(y!, m! - 1, d! + 1));
      where.fulfillmentDate = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
    } else if (date && date !== 'all') {
      where.fulfillmentDate = date;
    }
    return where;
  }

  async listAdmin(query: {
    status?: OrderStatus;
    fulfillmentType?: FulfillmentType;
    paymentStatus?: PaymentStatus;
    erpSyncStatus?: ErpSyncStatus;
    telegramNotifyStatus?: TelegramNotifyStatus;
    date?: string;
    q?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ items: OrderAdminListItemDto[]; total: number; page: number; pageSize: number }> {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 20));
    const where: Prisma.OrderWhereInput = { ...this.adminDateWhere(query.date) };
    if (query.status) where.status = query.status;
    if (query.fulfillmentType) where.fulfillmentType = query.fulfillmentType;
    if (query.paymentStatus) where.paymentStatus = query.paymentStatus;
    if (query.erpSyncStatus) where.erpSyncStatus = query.erpSyncStatus;
    if (query.telegramNotifyStatus) where.telegramNotifyStatus = query.telegramNotifyStatus;

    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { orderNumber: { contains: q, mode: 'insensitive' } },
        { purchaserName: { contains: q, mode: 'insensitive' } },
        { purchaserPhoneE164: { contains: q.replace(/\D/g, '') } },
        { recipientName: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.client.order.findMany({
        where,
        orderBy: [
          { fulfillmentDate: 'asc' },
          { timeWindowStartMinutes: 'asc' },
          { createdAt: 'asc' },
        ],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.order.count({ where }),
    ]);

    return {
      items: rows.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        fulfillmentType: o.fulfillmentType,
        fulfillmentDate: o.fulfillmentDate,
        timeWindowLabel: o.timeWindowLabel,
        timeWindowStartMinutes: o.timeWindowStartMinutes,
        purchaserName: o.purchaserName,
        purchaserPhoneE164: o.purchaserPhoneE164,
        recipientName: o.recipientName,
        totalMinor: o.totalMinor.toString(),
        currency: 'BYN',
        createdAt: o.createdAt.toISOString(),
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        erpSyncStatus: o.erpSyncStatus,
        telegramNotifyStatus: o.telegramNotifyStatus,
      })),
      total,
      page,
      pageSize,
    };
  }

  async getAdmin(id: string): Promise<OrderAdminDetailDto> {
    const order = await this.prisma.client.order.findUnique({
      where: { id },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        events: { orderBy: { createdAt: 'asc' } },
        deliveryAttempts: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!order) throw new NotFoundException();
    const outbox = await this.prisma.client.outboxEvent.findMany({
      where: { aggregateId: id },
      select: { id: true, eventType: true, status: true },
    });
    return mapAdminDetail(order, outbox);
  }

  async retryErp(id: string, actor: { id: string; requestId?: string }): Promise<OrderAdminDetailDto> {
    const order = await this.prisma.client.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException();
    const event = await this.prisma.client.outboxEvent.findFirst({
      where: { aggregateId: id, eventType: 'ORDER_CREATED' },
      orderBy: { createdAt: 'desc' },
    });
    if (!event) throw new NotFoundException('Нет ERP outbox-события для заказа');
    if (event.status === 'DELIVERED') {
      throw new ConflictException('Заказ уже передан в ERP');
    }
    if (event.status === 'PROCESSING') {
      throw new ConflictException('Идёт отправка в ERP — подождите');
    }
    const retried = await this.outbox.manualRetry(event.id);
    if (!retried.applied) {
      throw new ConflictException('Повтор ERP не применён — событие занято или уже доставлено');
    }
    await this.prisma.client.order.update({
      where: { id },
      data: { erpSyncStatus: 'PENDING' },
    });
    await this.audit.record({
      actorAdminUserId: actor.id,
      action: 'ORDER_STATUS_CHANGED',
      entityType: 'Order',
      entityId: id,
      requestId: actor.requestId ?? null,
      metadata: { manualRetry: 'ERP', outboxEventId: event.id, orderNumber: order.orderNumber },
    });
    return this.getAdmin(id);
  }

  async retryTelegram(
    id: string,
    actor: { id: string; requestId?: string },
  ): Promise<OrderAdminDetailDto> {
    const order = await this.prisma.client.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException();
    const event = await this.prisma.client.outboxEvent.findFirst({
      where: { aggregateId: id, eventType: 'TELEGRAM_NOTIFY' },
      orderBy: { createdAt: 'desc' },
    });
    if (!event) {
      throw new NotFoundException(
        'Нет Telegram-события. Дождитесь результата ERP или повторите ERP.',
      );
    }
    if (event.status === 'PROCESSING') {
      throw new ConflictException('Идёт отправка в Telegram — подождите');
    }
    // DELIVERED re-notify is allowed (at-least-once to chat). Same outbox id / eventId preserved
    // only for non-delivered retries; delivered reset clears remote reference intentionally.
    const retried = await this.outbox.manualRetry(event.id, {
      allowDelivered: event.status === 'DELIVERED',
    });
    if (!retried.applied) {
      throw new ConflictException('Повтор Telegram не применён — событие занято');
    }
    await this.prisma.client.order.update({
      where: { id },
      data: { telegramNotifyStatus: 'PENDING' },
    });
    await this.audit.record({
      actorAdminUserId: actor.id,
      action: 'ORDER_STATUS_CHANGED',
      entityType: 'Order',
      entityId: id,
      requestId: actor.requestId ?? null,
      metadata: {
        manualRetry: 'TELEGRAM',
        outboxEventId: event.id,
        orderNumber: order.orderNumber,
      },
    });
    return this.getAdmin(id);
  }

  async transition(
    id: string,
    toStatus: OrderStatus,
    actor: { id: string; requestId?: string },
  ): Promise<OrderAdminDetailDto> {
    // Load detail after commit: getAdmin uses the pool, not `tx`.
    await this.prisma.client.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id } });
      if (!order) throw new NotFoundException();

      if (!isOrderTransitionAllowed(order.status, toStatus, order.fulfillmentType)) {
        throw new ConflictException(
          `Переход ${order.status} → ${toStatus} недопустим для ${order.fulfillmentType}`,
        );
      }

      // Optimistic: only update if status unchanged (concurrent transition)
      const data: Prisma.OrderUpdateManyMutationInput = { status: toStatus };
      if (toStatus === 'CONFIRMED') data.confirmedAt = new Date();
      if (toStatus === 'COMPLETED') data.completedAt = new Date();

      const updated = await tx.order.updateMany({
        where: { id, status: order.status },
        data,
      });
      if (updated.count !== 1) {
        throw new ConflictException('Статус заказа уже изменён. Обновите страницу.');
      }

      await tx.orderEvent.create({
        data: {
          orderId: id,
          type: statusToEventType(toStatus),
          fromStatus: order.status,
          toStatus,
          actorAdminUserId: actor.id,
          requestId: actor.requestId ?? null,
        },
      });

      await this.audit.record(
        {
          actorAdminUserId: actor.id,
          action: 'ORDER_STATUS_CHANGED',
          entityType: 'Order',
          entityId: id,
          requestId: actor.requestId ?? null,
          metadata: {
            orderNumber: order.orderNumber,
            fromStatus: order.status,
            toStatus,
          },
        },
        tx,
      );
    });
    return this.getAdmin(id);
  }

  async cancel(
    id: string,
    reason: string,
    actor: { id: string; requestId?: string },
  ): Promise<OrderAdminDetailDto> {
    const trimmed = reason.trim();
    if (trimmed.length < 3 || trimmed.length > 500) {
      throw new BadRequestException('Укажите причину отмены (3–500 символов)');
    }
    await this.prisma.client.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id } });
      if (!order) throw new NotFoundException();
      if (!isOrderTransitionAllowed(order.status, 'CANCELLED', order.fulfillmentType)) {
        throw new ConflictException('Заказ нельзя отменить');
      }

      const updated = await tx.order.updateMany({
        where: { id, status: order.status },
        data: {
          status: 'CANCELLED',
          cancellationReason: trimmed,
          cancelledAt: new Date(),
        },
      });
      if (updated.count !== 1) {
        throw new ConflictException('Статус заказа уже изменён. Обновите страницу.');
      }

      await tx.orderEvent.create({
        data: {
          orderId: id,
          type: 'ORDER_CANCELLED',
          fromStatus: order.status,
          toStatus: 'CANCELLED',
          message: trimmed,
          actorAdminUserId: actor.id,
          requestId: actor.requestId ?? null,
        },
      });

      await this.audit.record(
        {
          actorAdminUserId: actor.id,
          action: 'ORDER_CANCELLED',
          entityType: 'Order',
          entityId: id,
          requestId: actor.requestId ?? null,
          metadata: {
            orderNumber: order.orderNumber,
            fromStatus: order.status,
            // Do not store full free-text reason in audit if sensitive — keep short flag
            hasReason: true,
          },
        },
        tx,
      );
    });
    return this.getAdmin(id);
  }
}

function mapItem(item: {
  id: string;
  productName: string;
  productSlug: string;
  productErpSku?: string | null;
  variantName: string;
  primaryImageUrl: string | null;
  quantity: number;
  unitPriceMinor: bigint;
  lineTotalMinor: bigint;
  baseUnitPriceMinor?: bigint | null;
  optionsTotalMinor?: bigint | null;
  optionsSnapshot?: unknown;
}): OrderItemPublicDto {
  const snapshot = Array.isArray(item.optionsSnapshot)
    ? (item.optionsSnapshot as OrderItemPublicDto['optionsSnapshot'])
    : null;
  return {
    id: item.id,
    productName: item.productName,
    productSlug: item.productSlug,
    productErpSku: item.productErpSku ?? null,
    variantName: item.variantName,
    primaryImageUrl: item.primaryImageUrl,
    quantity: item.quantity,
    unitPriceMinor: item.unitPriceMinor.toString(),
    baseUnitPriceMinor:
      item.baseUnitPriceMinor === undefined || item.baseUnitPriceMinor === null
        ? null
        : item.baseUnitPriceMinor.toString(),
    optionsTotalMinor: (item.optionsTotalMinor ?? 0n).toString(),
    optionsSnapshot: snapshot,
    lineTotalMinor: item.lineTotalMinor.toString(),
    currency: 'BYN',
  };
}

/** Public tracking — no ERP article codes (admin detail keeps them via mapItem). */
function mapTrackingItem(item: Parameters<typeof mapItem>[0]): OrderItemPublicDto {
  const mapped = mapItem(item);
  const { productErpSku: _sku, ...rest } = mapped;
  return {
    ...rest,
    optionsSnapshot: mapped.optionsSnapshot?.map(({ erpSku: _erp, ...opt }) => opt) ?? null,
  };
}

function toPublicValidatedLine(line: ValidatedCartLine): CheckoutValidatedLineDto {
  const { productErpSku: _sku, originalUnitPriceMinor: _orig, promotionType: _promo, ...rest } =
    line;
  return {
    ...rest,
    optionsSnapshot: line.optionsSnapshot.map(({ erpSku: _erp, ...opt }) => opt),
  };
}

function mapEvent(e: {
  id: string;
  type: OrderEventType;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus | null;
  message: string | null;
  createdAt: Date;
}): OrderEventDto {
  return {
    id: e.id,
    type: e.type,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    message: e.message,
    createdAt: e.createdAt.toISOString(),
  };
}

function mapAttempt(a: {
  id: string;
  channel: 'ERP' | 'TELEGRAM';
  outboxEventId: string | null;
  attemptNumber: number;
  outcome: 'SUCCESS' | 'FAILURE' | 'SKIPPED';
  remoteReference: string | null;
  errorCode: string | null;
  errorSanitized: string | null;
  nextAttemptAt: Date | null;
  meta: unknown;
  createdAt: Date;
}): IntegrationDeliveryAttemptDto {
  return {
    id: a.id,
    channel: a.channel,
    outboxEventId: a.outboxEventId,
    attemptNumber: a.attemptNumber,
    outcome: a.outcome,
    remoteReference: a.remoteReference,
    errorCode: a.errorCode,
    errorSanitized: a.errorSanitized,
    nextAttemptAt: a.nextAttemptAt?.toISOString() ?? null,
    meta:
      a.meta && typeof a.meta === 'object' && !Array.isArray(a.meta)
        ? (a.meta as Record<string, unknown>)
        : null,
    createdAt: a.createdAt.toISOString(),
  };
}

function mapAdminDetail(
  order: {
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
    subtotalMinor: bigint;
    deliveryFeeMinor: bigint;
    totalMinor: bigint;
    paymentMethod: PaymentMethod;
    paymentStatus: PaymentStatus;
    paidAt: Date | null;
    paymentProvider: string | null;
    paymentExternalId: string | null;
    erpSyncStatus: ErpSyncStatus;
    erpRemoteReference: string | null;
    telegramNotifyStatus: TelegramNotifyStatus;
    cancellationReason: string | null;
    cancelledAt: Date | null;
    confirmedAt: Date | null;
    completedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    items: Array<{
      id: string;
      productName: string;
      productSlug: string;
      variantName: string;
      primaryImageUrl: string | null;
      quantity: number;
      unitPriceMinor: bigint;
      lineTotalMinor: bigint;
    }>;
    events: Array<{
      id: string;
      type: OrderEventType;
      fromStatus: OrderStatus | null;
      toStatus: OrderStatus | null;
      message: string | null;
      createdAt: Date;
    }>;
    deliveryAttempts: Array<{
      id: string;
      channel: 'ERP' | 'TELEGRAM';
      outboxEventId: string | null;
      attemptNumber: number;
      outcome: 'SUCCESS' | 'FAILURE' | 'SKIPPED';
      remoteReference: string | null;
      errorCode: string | null;
      errorSanitized: string | null;
      nextAttemptAt: Date | null;
      meta: unknown;
      createdAt: Date;
    }>;
  },
  outbox: Array<{ id: string; eventType: string; status: string }>,
): OrderAdminDetailDto {
  const erpOutbox = outbox.find((e) => e.eventType === 'ORDER_CREATED');
  const tgOutbox = outbox
    .filter((e) => e.eventType === 'TELEGRAM_NOTIFY')
    .sort((a, b) => a.id.localeCompare(b.id))
    .at(-1);
  const canRetryErp = Boolean(
    erpOutbox && ['PENDING', 'RETRY', 'FAILED'].includes(erpOutbox.status),
  );
  const canRetryTelegram = Boolean(
    tgOutbox && ['PENDING', 'RETRY', 'FAILED', 'DELIVERED'].includes(tgOutbox.status),
  );

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    fulfillmentType: order.fulfillmentType,
    purchaserName: order.purchaserName,
    purchaserPhoneE164: order.purchaserPhoneE164,
    recipientName: order.recipientName,
    recipientPhoneE164: order.recipientPhoneE164,
    surprise: order.surprise,
    addressKnown: order.addressKnown,
    deliveryAddress: order.deliveryAddress,
    addressDetails: order.addressDetails,
    fulfillmentDate: order.fulfillmentDate,
    timeWindowId: order.timeWindowId,
    timeWindowLabel: order.timeWindowLabel,
    timeWindowStartMinutes: order.timeWindowStartMinutes,
    timeWindowEndMinutes: order.timeWindowEndMinutes,
    cardMessage: order.cardMessage,
    anonymousCard: order.anonymousCard,
    customerComment: order.customerComment,
    currency: 'BYN',
    subtotalMinor: order.subtotalMinor.toString(),
    deliveryFeeMinor: order.deliveryFeeMinor.toString(),
    totalMinor: order.totalMinor.toString(),
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    paidAt: order.paidAt?.toISOString() ?? null,
    paymentProvider: order.paymentProvider,
    paymentExternalId: order.paymentExternalId,
    erpSyncStatus: order.erpSyncStatus,
    erpRemoteReference: order.erpRemoteReference,
    telegramNotifyStatus: order.telegramNotifyStatus,
    cancellationReason: order.cancellationReason,
    cancelledAt: order.cancelledAt?.toISOString() ?? null,
    confirmedAt: order.confirmedAt?.toISOString() ?? null,
    completedAt: order.completedAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    items: order.items.map(mapItem),
    events: order.events.map(mapEvent),
    deliveryAttempts: order.deliveryAttempts.map(mapAttempt),
    allowedTransitions: allowedOrderTransitions(order.status, order.fulfillmentType),
    canRetryErp,
    canRetryTelegram,
  };
}

/**
 * Stable hash of commercially relevant create payload for idempotency conflict detection.
 * Confirmed quote amounts are intentionally excluded so a successful create can be
 * replayed after prices drift (same cart + contacts → same order).
 * Option value ids are included (v2). Legacy v1 hashes omit options for replay compat.
 */
export function hashCreateOrderPayload(dto: CreateOrderRequest): string {
  return hashCreateOrderPayloadVersion(dto, 'v2');
}

/** Pre-option-hash algorithm kept so already-stored idempotency records still replay. */
export function hashCreateOrderPayloadLegacy(dto: CreateOrderRequest): string {
  return hashCreateOrderPayloadVersion(dto, 'v1');
}

function hashCreateOrderPayloadVersion(
  dto: CreateOrderRequest,
  version: 'v1' | 'v2',
): string {
  const items = [...dto.items]
    .map((i) => {
      const base: {
        productId: string;
        variantId: string;
        quantity: number;
        optionValueIds?: string[];
      } = {
        productId: i.productId,
        variantId: i.variantId,
        quantity: i.quantity,
      };
      if (version === 'v2') {
        base.optionValueIds = [...(i.optionValueIds ?? [])].sort();
      }
      return base;
    })
    .sort((a, b) => {
      const byVariant = a.variantId.localeCompare(b.variantId);
      if (byVariant !== 0) return byVariant;
      const aOpts = (a.optionValueIds ?? []).join(',');
      const bOpts = (b.optionValueIds ?? []).join(',');
      return aOpts.localeCompare(bOpts);
    });
  const canonical = {
    items,
    fulfillmentType: dto.fulfillmentType,
    purchaserName: dto.purchaserName.trim(),
    purchaserPhone: dto.purchaserPhone.replace(/\D/g, ''),
    recipientName: dto.recipientName?.trim() ?? null,
    recipientPhone: dto.recipientPhone?.replace(/\D/g, '') ?? null,
    surprise: Boolean(dto.surprise),
    addressKnown: dto.addressKnown !== false,
    deliveryAddress: dto.deliveryAddress?.trim() ?? null,
    addressDetails: dto.addressDetails?.trim() ?? null,
    fulfillmentDate: dto.fulfillmentDate,
    timeWindowId: dto.timeWindowId,
    cardMessage: dto.cardMessage?.trim() ?? null,
    anonymousCard: Boolean(dto.anonymousCard),
    customerComment: dto.customerComment?.trim() ?? null,
    paymentMethod: dto.paymentMethod === 'CARD_ONLINE' ? 'CARD_ONLINE' : 'CASH_ON_DELIVERY',
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function idempotencyHashesMatch(
  storedHash: string,
  dto: CreateOrderRequest,
): boolean {
  return (
    storedHash === hashCreateOrderPayload(dto) ||
    storedHash === hashCreateOrderPayloadLegacy(dto)
  );
}
