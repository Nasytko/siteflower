import { ConflictException, Injectable } from '@nestjs/common';
import {
  defaultStorefrontSettings,
  type StorefrontSettingsAdminDto,
  type StorefrontSettingsPublicDto,
  type UpdateStorefrontSettingsDto,
} from '@bouquet-one/contracts';
import type { Prisma } from '@bouquet-one/database';
import { AuditService } from '../audit/audit.service';
import { hashIp } from '../auth/crypto.util';
import {
  coercePublicHttpUrl,
  optionalPublicHttpUrl,
  optionalPublicMediaUrl,
} from '../common/public-media-url.util';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../database/prisma.service';
import type { ActorContext } from '../common/actor.util';
import { SINGLETON_AUDIT_ENTITY_ID } from '../common/singleton-audit.util';
import { StorefrontRevalidateService } from './storefront-revalidate.service';

const SINGLETON_ID = 1;
const OCC_CONFLICT_MESSAGE =
  'Данные изменены другим пользователем. Обновите страницу и сохраните снова.';

type StorefrontSettingsRow = Prisma.StorefrontSettingsGetPayload<object>;

@Injectable()
export class StorefrontSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly appConfig: AppConfigService,
    private readonly revalidate: StorefrontRevalidateService,
  ) {}

  async getPublic(): Promise<StorefrontSettingsPublicDto> {
    const row = await this.getOrCreate();
    return this.toPublicDto(row);
  }

  async getAdmin(): Promise<StorefrontSettingsAdminDto> {
    const row = await this.getOrCreate();
    return this.toAdminDto(row);
  }

  async update(
    input: UpdateStorefrontSettingsDto,
    actor: ActorContext,
  ): Promise<StorefrontSettingsAdminDto> {
    await this.getOrCreate();

    const data: Prisma.StorefrontSettingsUpdateManyMutationInput = {
      ...(input.brandName === undefined ? {} : { brandName: input.brandName.trim() }),
      ...(input.city === undefined ? {} : { city: input.city.trim() }),
      ...(input.phone === undefined ? {} : { phone: this.nullableTrim(input.phone) }),
      ...(input.email === undefined ? {} : { email: this.nullableTrim(input.email) }),
      ...(input.address === undefined ? {} : { address: this.nullableTrim(input.address) }),
      ...(input.workingHours === undefined
        ? {}
        : { workingHours: this.nullableTrim(input.workingHours) }),
      ...(input.deliverySummary === undefined
        ? {}
        : { deliverySummary: this.nullableTrim(input.deliverySummary) }),
      ...(input.aboutSummary === undefined
        ? {}
        : { aboutSummary: this.nullableTrim(input.aboutSummary) }),
      ...(input.instagramUrl === undefined
        ? {}
        : { instagramUrl: optionalPublicHttpUrl(input.instagramUrl, 'instagramUrl') }),
      ...(input.telegramUrl === undefined
        ? {}
        : { telegramUrl: optionalPublicHttpUrl(input.telegramUrl, 'telegramUrl') }),
      ...(input.substitutionNote === undefined
        ? {}
        : { substitutionNote: this.nullableTrim(input.substitutionNote) }),
      ...(input.whatsappUrl === undefined
        ? {}
        : { whatsappUrl: optionalPublicHttpUrl(input.whatsappUrl, 'whatsappUrl') }),
      ...(input.outOfCityDeliveryNote === undefined
        ? {}
        : { outOfCityDeliveryNote: this.nullableTrim(input.outOfCityDeliveryNote) }),
      ...(input.photoReportNote === undefined
        ? {}
        : { photoReportNote: this.nullableTrim(input.photoReportNote) }),
      ...(input.packagingNote === undefined
        ? {}
        : { packagingNote: this.nullableTrim(input.packagingNote) }),
      ...(input.packagingImageUrl === undefined
        ? {}
        : { packagingImageUrl: optionalPublicMediaUrl(input.packagingImageUrl, 'packagingImageUrl') }),
    };

    await this.prisma.client.$transaction(async (tx) => {
      const result = await tx.storefrontSettings.updateMany({
        where: { id: SINGLETON_ID, version: input.expectedVersion },
        data: { ...data, version: { increment: 1 } },
      });
      if (result.count === 0) {
        throw new ConflictException(OCC_CONFLICT_MESSAGE);
      }

      await this.audit.record(
        {
          actorAdminUserId: actor.actorId,
          action: 'STOREFRONT_SETTINGS_UPDATED',
          entityType: 'StorefrontSettings',
          entityId: SINGLETON_AUDIT_ENTITY_ID,
          metadata: { fields: Object.keys(data), singletonId: SINGLETON_ID },
          requestId: actor.requestId,
          ipHash: hashIp(actor.ip, this.appConfig.sessionHmacSecret),
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    return this.getAdmin().then(async (dto) => {
      await this.revalidate.ping({ tags: ['storefront'], paths: ['/'] });
      return dto;
    });
  }

  private async getOrCreate(): Promise<StorefrontSettingsRow> {
    const existing = await this.prisma.client.storefrontSettings.findUnique({
      where: { id: SINGLETON_ID },
    });
    if (existing) {
      return existing;
    }

    const defaults = defaultStorefrontSettings();
    try {
      return await this.prisma.client.storefrontSettings.create({
        data: {
          id: SINGLETON_ID,
          brandName: defaults.brandName,
          city: defaults.city,
          phone: defaults.phone,
          email: defaults.email,
          address: defaults.address,
          workingHours: defaults.workingHours,
          deliverySummary: defaults.deliverySummary,
          aboutSummary: defaults.aboutSummary,
          instagramUrl: defaults.instagramUrl,
          telegramUrl: defaults.telegramUrl,
          substitutionNote: defaults.substitutionNote,
        },
      });
    } catch {
      const raced = await this.prisma.client.storefrontSettings.findUnique({
        where: { id: SINGLETON_ID },
      });
      if (raced) {
        return raced;
      }
      throw new ConflictException('Unable to initialize storefront settings');
    }
  }

  private toPublicDto(row: StorefrontSettingsRow): StorefrontSettingsPublicDto {
    return {
      brandName: row.brandName,
      city: row.city,
      phone: row.phone,
      email: row.email,
      address: row.address,
      workingHours: row.workingHours,
      deliverySummary: row.deliverySummary,
      aboutSummary: row.aboutSummary,
      // Rows predating the href validator may store a bare host (`t.me/…`);
      // normalize on read so legacy links keep rendering and the admin can save
      // the form without first re-typing an untouched field.
      instagramUrl: coercePublicHttpUrl(row.instagramUrl),
      telegramUrl: coercePublicHttpUrl(row.telegramUrl),
      substitutionNote: row.substitutionNote,
      whatsappUrl: coercePublicHttpUrl(row.whatsappUrl),
      outOfCityDeliveryNote: row.outOfCityDeliveryNote,
      photoReportNote: row.photoReportNote,
      packagingNote: row.packagingNote,
      packagingImageUrl: row.packagingImageUrl,
    };
  }

  private toAdminDto(row: StorefrontSettingsRow): StorefrontSettingsAdminDto {
    return {
      ...this.toPublicDto(row),
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private nullableTrim(value: string | null): string | null {
    if (value === null) {
      return null;
    }
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  }
}
