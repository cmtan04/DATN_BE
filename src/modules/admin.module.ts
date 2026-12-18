import { Module } from '@nestjs/common';
import { OwnerController } from '@/controllers/admin/owner.controller';
import { OwnerService } from '@/services/admin/owner.service';
import { NotificationDataModule } from './notification-data.module';
import { OtpModule } from './OTP.module';
import { UserModule } from './user.module';
import { LocationController } from '@/controllers/admin/location.controller';
import { LocationModule } from './location.module';
import { LocationService } from '@/services/admin/location.service';

@Module({
  imports: [UserModule, LocationModule, NotificationDataModule, OtpModule],
  controllers: [OwnerController, LocationController],
  providers: [OwnerService, LocationService],
})
export class AdminModule {}
