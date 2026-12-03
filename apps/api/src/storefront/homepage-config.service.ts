import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import {
  defaultHomepageConfig,
  defaultHomepageHeroSlides,
  homepageHeroSlidesForDisplay,
  type HomepageConfigAdminDto,
  type HomepageConfigDto,
  type HomepageHeroSlideDto,
} from '@bouquet-one/contracts';
import type { Prisma } from '@bouquet-one/database';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { hashIp } from '../auth/crypto.util';
import { optionalPublicMediaUrl } from '../common/public-media-url.util';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../database/prisma.service';
import type { ActorContext } from '../common/actor.util';
import { SINGLETON_AUDIT_ENTITY_ID } from '../common/singleton-audit.util';
import { StorefrontRevalidateService } from './storefront-revalidate.service';

const SINGLETON_ID = 1;
const OCC_CONFLICT_MESSAGE =
  'Данные изменены другим пользователем. Обновите страницу и сохраните снова.';

type HomepageConfigRow = Prisma.HomepageConfigGetPayload<object>;

const heroSlideSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    imageUrl: z.string().trim().min(1).max(500).nullable(),
    enabled: z.boolean(),
    sortOrder: z.number().int().min(0).max(10_000),
  })
  .strict()
  .superRefine((slide, ctx) => {
    if (slide.imageUrl == null || slide.imageUrl.trim() === '') return;
    try {
      optionalPublicMediaUrl(slide.imageUrl, 'imageUrl');
    } catch (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: error instanceof Error ? error.message : 'imageUrl must be a valid URL',
        path: ['imageUrl'],
      });
    }
  });

const homepageConfigSchema = z
  .object({
    heroSlides: z.array(heroSlideSchema).min(1).max(12),
    seoTitle: z.string().trim().max(200).nullable().optional(),
    seoDescription: z.string().trim().max(320).nullable().optional(),
    h1: z.string().trim().max(200).nullable().optional(),
  })
  .passthrough();

function trimOrNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Normalize legacy rich slides / hero object down to image-only entries. */
export function migrateLegacyHomepageConfig(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaultHomepageConfig();
  }
  const input = raw as Record<string, unknown>;
  const defaults = defaultHomepageConfig();

  let heroSlides: HomepageHeroSlideDto[] = [];
  if (Array.isArray(input.heroSlides) && input.heroSlides.length > 0) {
    heroSlides = input.heroSlides
      .filter((slide): slide is Record<string, unknown> => Boolean(slide) && typeof slide === 'object')
      .map((slide, index) => ({
        id: typeof slide.id === 'string' && slide.id.trim() ? slide.id.trim() : `slide-${index + 1}`,
        imageUrl:
          typeof slide.imageUrl === 'string' && slide.imageUrl.trim()
            ? slide.imageUrl.trim()
            : null,
        enabled: slide.enabled !== false,
        sortOrder:
          typeof slide.sortOrder === 'number' && Number.isFinite(slide.sortOrder)
            ? slide.sortOrder
            : (index + 1) * 10,
      }));
  } else if (input.hero && typeof input.hero === 'object' && !Array.isArray(input.hero)) {
    const hero = input.hero as Record<string, unknown>;
    heroSlides = [
      {
        id: 'main',
        imageUrl:
          typeof hero.imageUrl === 'string' && hero.imageUrl.trim() ? hero.imageUrl.trim() : null,
        enabled: true,
        sortOrder: 10,
      },
    ];
  }

  if (heroSlides.length === 0) {
    heroSlides = defaults.heroSlides;
  }

  return {
    heroSlides: homepageHeroSlidesForDisplay(heroSlides),
    seoTitle: typeof input.seoTitle === 'string' ? input.seoTitle : null,
    seoDescription: typeof input.seoDescription === 'string' ? input.seoDescription : null,
    h1: typeof input.h1 === 'string' ? input.h1 : null,
  };
}

export function parseHomepageConfig(raw: unknown, mode: 'read' | 'write'): HomepageConfigDto {
  const migrated = migrateLegacyHomepageConfig(raw);
  const result = homepageConfigSchema.safeParse(migrated);
  if (!result.success) {
    if (mode === 'read') return defaultHomepageConfig();
    throw new BadRequestException(result.error.issues[0]?.message ?? 'Некорректная конфигурация главной');
  }

  const slides = homepageHeroSlidesForDisplay(
    result.data.heroSlides.map((slide) => ({
      id: slide.id,
      imageUrl: slide.imageUrl,
      enabled: slide.enabled,
      sortOrder: slide.sortOrder,
    })),
  );

  if (mode === 'write') {
    const banner = slides[0];
    if (!banner) throw new BadRequestException('Нужен ровно один баннер');
    if (banner.enabled && !banner.imageUrl?.trim()) {
      throw new BadRequestException('У баннера должно быть фото');
    }
  }

  return {
    heroSlides: slides.length > 0 ? slides : defaultHomepageHeroSlides(),
    seoTitle: trimOrNull(result.data.seoTitle ?? null),
    seoDescription: trimOrNull(result.data.seoDescription ?? null),
    h1: trimOrNull(result.data.h1 ?? null),
  };
}

@Injectable()
export class HomepageConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly appConfig: AppConfigService,
    private readonly revalidate: StorefrontRevalidateService,
  ) {}

  async getPublic(): Promise<HomepageConfigDto> {
    try {
      const row = await this.getOrCreate();
      return this.configFromRow(row);
    } catch {
      return defaultHomepageConfig();
    }
  }

  async getAdmin(): Promise<HomepageConfigAdminDto> {
    const row = await this.getOrCreate();
    const stored = this.configFromRow(row);
    return {
      ...stored,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async updateSeo(
    input: {
      expectedVersion: number;
      seoTitle?: string | null;
      seoDescription?: string | null;
      h1?: string | null;
    },
    actor: ActorContext,
  ): Promise<HomepageConfigAdminDto> {
    const row = await this.getOrCreate();
    const current = this.configFromRow(row);
    const config: HomepageConfigDto = {
      heroSlides: current.heroSlides,
      seoTitle: input.seoTitle === undefined ? current.seoTitle : trimOrNull(input.seoTitle),
      seoDescription:
        input.seoDescription === undefined
          ? current.seoDescription
          : trimOrNull(input.seoDescription),
      h1: input.h1 === undefined ? current.h1 : trimOrNull(input.h1),
    };

    await this.persistConfig(config, input.expectedVersion, actor, {
      seoOnly: true,
      hasManualTitle: Boolean(config.seoTitle),
      hasManualDescription: Boolean(config.seoDescription),
      hasManualH1: Boolean(config.h1),
    });

    const dto = await this.getAdmin();
    await this.revalidate.ping({ tags: ['storefront', 'homepage'], paths: ['/'] });
    return dto;
  }

  async updateHeroSlides(
    input: {
      expectedVersion: number;
      heroSlides: HomepageHeroSlideDto[];
    },
    actor: ActorContext,
  ): Promise<HomepageConfigAdminDto> {
    if (input.heroSlides.length !== 1) {
      throw new BadRequestException('Нужен ровно один баннер');
    }
    const banner = input.heroSlides[0]!;
    if (banner.enabled && !banner.imageUrl?.trim()) {
      throw new BadRequestException('У баннера должно быть фото');
    }

    const row = await this.getOrCreate();
    const current = this.configFromRow(row);
    const config = parseHomepageConfig(
      {
        ...current,
        heroSlides: input.heroSlides,
      },
      'write',
    );

    await this.persistConfig(config, input.expectedVersion, actor, {
      heroSlidesOnly: true,
      slideCount: config.heroSlides.length,
      enabledSlideCount: config.heroSlides.filter((slide) => slide.enabled).length,
    });

    const dto = await this.getAdmin();
    await this.revalidate.ping({ tags: ['storefront', 'homepage'], paths: ['/'] });
    return dto;
  }

  private async persistConfig(
    config: HomepageConfigDto,
    expectedVersion: number,
    actor: ActorContext,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.prisma.client.$transaction(async (tx) => {
        const result = await tx.homepageConfig.updateMany({
          where: { id: SINGLETON_ID, version: expectedVersion },
          data: {
            config: config as Prisma.InputJsonValue,
            version: { increment: 1 },
          },
        });
        if (result.count === 0) {
          throw new ConflictException(OCC_CONFLICT_MESSAGE);
        }

        await this.audit.record(
          {
            actorAdminUserId: actor.actorId,
            action: 'HOMEPAGE_CONFIG_UPDATED',
            entityType: 'HomepageConfig',
            entityId: SINGLETON_AUDIT_ENTITY_ID,
            metadata: { ...metadata, singletonId: SINGLETON_ID },
            requestId: actor.requestId,
            ipHash: hashIp(actor.ip, this.appConfig.sessionHmacSecret),
            userAgent: actor.userAgent,
          },
          tx,
        );
      });
    } catch (err) {
      if (err instanceof ConflictException || err instanceof BadRequestException) throw err;
      throw err;
    }
  }

  private async getOrCreate(): Promise<HomepageConfigRow> {
    const existing = await this.prisma.client.homepageConfig.findUnique({
      where: { id: SINGLETON_ID },
    });
    if (existing) {
      return existing;
    }

    const defaults = defaultHomepageConfig();
    try {
      return await this.prisma.client.homepageConfig.create({
        data: {
          id: SINGLETON_ID,
          config: defaults as Prisma.InputJsonValue,
          version: 1,
        },
      });
    } catch {
      const raced = await this.prisma.client.homepageConfig.findUnique({
        where: { id: SINGLETON_ID },
      });
      if (!raced) throw new ConflictException(OCC_CONFLICT_MESSAGE);
      return raced;
    }
  }

  private configFromRow(row: HomepageConfigRow): HomepageConfigDto {
    return parseHomepageConfig(row.config, 'read');
  }
}
