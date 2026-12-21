import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OwnerController } from '@/controllers/admin/owner.controller';
import { AdminReportController } from '@/controllers/admin/admin-report.controller';
import { AdminUserController } from '@/controllers/admin/admin-user.controller';
import { OwnerService } from '@/services/admin/owner.service';
import { ReportService } from '@/services/report.service';
import { AdminUserService } from '@/services/admin/admin-user.service';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { NotificationDataModule } from './notification-data.module';
import { OtpModule } from './OTP.module';
import { UserModule } from './user.module';
import { LocationController } from '@/controllers/admin/location.controller';
import { LocationModule } from './location.module';
import { LocationService } from '@/services/admin/location.service';

@Module({
  imports: [
    UserModule,
    LocationModule,
    NotificationDataModule,
    OtpModule,
    TypeOrmModule.forFeature([
      TBBooking,
      TBLocation,
      TBUserDefault,
      TBRefundRequest,
      TBOwnerApplication,
    ]),
  ],
  controllers: [
    OwnerController,
    LocationController,
    AdminReportController,
    AdminUserController,
  ],
  providers: [OwnerService, LocationService, ReportService, AdminUserService],
})
export class AdminModule {}
