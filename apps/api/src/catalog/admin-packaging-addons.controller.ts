import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type { Request } from 'express';
import {
  ERP_SKU_PATTERN,
  normalizeErpSku,
  PACKAGING_ADDON_KINDS,
  PACKAGING_ADDON_PRICING_MODES,
  type PackagingAddonKind,
  type PackagingAddonPricingMode,
} from '@bouquet-one/contracts';
import { CurrentAdmin, type AuthenticatedAdmin } from '../auth/current-admin.decorator';
import { RequirePermissions } from '../auth/decorators';
import { actorFrom } from '../common/actor.util';
import { ExpectedVersionDto } from './products.dto';
import { PackagingAddonsService } from './packaging-addons.service';

const PRICE_MINOR_PATTERN = /^\d{1,15}$/;
const SHADE_HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;

class PackagingAddonShadeApiDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsUUID()
  id?: string | null;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  /** Required for a normal shade; the system shade ignores it (the service clears it). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @Matches(SHADE_HEX_PATTERN, { message: 'hex must be #rrggbb' })
  hex?: string | null;

  @IsOptional()
  @IsBoolean()
  system?: boolean;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-1)
  @Max(9999)
  sortOrder?: number;
}

class PackagingAddonTierDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @Matches(PRICE_MINOR_PATTERN, { message: 'maxBaseMinor must be integer minor units as a string' })
  maxBaseMinor?: string | null;

  @IsString()
  @Matches(PRICE_MINOR_PATTERN, { message: 'surchargeMinor must be integer minor units as a string' })
  surchargeMinor!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;
}

class CreatePackagingAddonDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsIn([...PACKAGING_ADDON_KINDS])
  kind?: PackagingAddonKind;

  @IsOptional()
  @IsIn([...PACKAGING_ADDON_PRICING_MODES])
  pricingMode?: PackagingAddonPricingMode;

  @IsOptional()
  @IsString()
  @Matches(PRICE_MINOR_PATTERN, { message: 'surchargeMinor must be integer minor units as a string' })
  surchargeMinor?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => PackagingAddonTierDto)
  tiers?: PackagingAddonTierDto[];

  /** Raster only (the media gate refuses SVG); null clears the override. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(1000)
  illustrationUrl?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(24)
  @ValidateNested({ each: true })
  @Type(() => PackagingAddonShadeApiDto)
  shades?: PackagingAddonShadeApiDto[];

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(64)
  @Matches(ERP_SKU_PATTERN, {
    message: 'erpSku must be A–Z / 0–9 / . _ - and start with alphanumeric',
  })
  erpSku?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;
}

class UpdatePackagingAddonDto extends ExpectedVersionDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsIn([...PACKAGING_ADDON_KINDS])
  kind?: PackagingAddonKind;

  @IsOptional()
  @IsIn([...PACKAGING_ADDON_PRICING_MODES])
  pricingMode?: PackagingAddonPricingMode;

  @IsOptional()
  @IsString()
  @Matches(PRICE_MINOR_PATTERN, { message: 'surchargeMinor must be integer minor units as a string' })
  surchargeMinor?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => PackagingAddonTierDto)
  tiers?: PackagingAddonTierDto[];

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(1000)
  illustrationUrl?: string | null;

  /** Omitted entirely → palette untouched; sent → replaced under the § 9 rules. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(24)
  @ValidateNested({ each: true })
  @Type(() => PackagingAddonShadeApiDto)
  shades?: PackagingAddonShadeApiDto[];

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(64)
  @Matches(ERP_SKU_PATTERN, {
    message: 'erpSku must be A–Z / 0–9 / . _ - and start with alphanumeric',
  })
  erpSku?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;
}

@ApiTags('admin-packaging-addons')
@Controller('admin/catalog/packaging-addons')
export class AdminPackagingAddonsController {
  constructor(private readonly packagingAddons: PackagingAddonsService) {}

  @Get()
  @RequirePermissions('CATALOG_READ')
  list(@Query('includeInactive') includeInactive?: string) {
    return this.packagingAddons.list({
      includeInactive: includeInactive === '1' || includeInactive === 'true',
    });
  }

  @Get(':id')
  @RequirePermissions('CATALOG_READ')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.packagingAddons.get(id);
  }

  @Post()
  @RequirePermissions('CATALOG_CREATE')
  create(
    @Body() body: CreatePackagingAddonDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.packagingAddons.create(
      {
        name: body.name,
        kind: body.kind,
        pricingMode: body.pricingMode,
        surchargeMinor: body.surchargeMinor,
        tiers: body.tiers,
        illustrationUrl: body.illustrationUrl,
        shades: body.shades,
        erpSku: body.erpSku === undefined ? undefined : normalizeErpSku(body.erpSku),
        active: body.active,
        sortOrder: body.sortOrder,
      },
      actorFrom(admin, req),
    );
  }

  @Patch(':id')
  @RequirePermissions('CATALOG_UPDATE')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdatePackagingAddonDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.packagingAddons.update(
      id,
      {
        name: body.name,
        kind: body.kind,
        pricingMode: body.pricingMode,
        surchargeMinor: body.surchargeMinor,
        tiers: body.tiers,
        illustrationUrl: body.illustrationUrl,
        shades: body.shades,
        erpSku: body.erpSku === undefined ? undefined : normalizeErpSku(body.erpSku),
        active: body.active,
        sortOrder: body.sortOrder,
        expectedVersion: body.expectedVersion,
      },
      actorFrom(admin, req),
    );
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('CATALOG_UPDATE')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() _body: ExpectedVersionDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ): Promise<void> {
    await this.packagingAddons.remove(id, actorFrom(admin, req));
  }
}
