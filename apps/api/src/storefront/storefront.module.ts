import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { MediaModule } from '../media/media.module';
import { AdminHomepageController } from './admin-homepage.controller';
import { AdminInstagramController } from './admin-instagram.controller';
import { AdminStorefrontSettingsController } from './admin-storefront-settings.controller';
import { HomepageConfigService } from './homepage-config.service';
import { InstagramService } from './instagram.service';
import { PublicStorefrontController } from './public-storefront.controller';
import { StorefrontSettingsService } from './storefront-settings.service';

@Module({
  imports: [AuditModule, MediaModule],
  controllers: [
    AdminHomepageController,
    AdminInstagramController,
    AdminStorefrontSettingsController,
    PublicStorefrontController,
  ],
  providers: [StorefrontSettingsService, HomepageConfigService, InstagramService],
  exports: [StorefrontSettingsService, HomepageConfigService, InstagramService],
})
export class StorefrontModule {}