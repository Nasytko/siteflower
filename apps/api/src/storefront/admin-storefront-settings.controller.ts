import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { RequirePermissions } from '../auth/decorators';
import { CurrentAdmin, type AuthenticatedAdmin } from '../auth/current-admin.decorator';
import { actorFrom } from '../common/actor.util';
import { UpdateStorefrontSettingsDto } from './storefront.dto';
import { StorefrontSettingsService } from './storefront-settings.service';

@ApiTags('admin-storefront-settings')
@Controller('admin/storefront/settings')
export class AdminStorefrontSettingsController {
  constructor(private readonly settings: StorefrontSettingsService) {}

  @Get()
  @RequirePermissions('CONTENT_READ')
  get() {
    return this.settings.getAdmin();
  }

  @Patch()
  @RequirePermissions('CONTENT_UPDATE')
  update(
    @Body() body: UpdateStorefrontSettingsDto,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Req() req: Request,
  ) {
    return this.settings.update(body, actorFrom(admin, req));
  }
}
