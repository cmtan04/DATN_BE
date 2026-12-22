import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OwnerController } from '@/controllers/admin/owner.controller';
import { AdminPayoutController } from '@/controllers/admin/admin-payout.controller';
import { AdminReportController } from '@/controllers/admin/admin-report.controller';
import { AdminUserController } from '@/controllers/admin/admin-user.controller';
import { AdminModerationController } from '@/controllers/admin/admin-moderation.controller';
import { OwnerService } from '@/services/admin/owner.service';
import { PayoutService } from '@/services/payout.service';
import { ReportService } from '@/services/report.service';
import { AdminUserService } from '@/services/admin/admin-user.service';
import { AdminModerationService } from '@/services/admin/admin-moderation.service';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationType } from '@/entities/location/location_type.entity';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import { TBReviewReport } from '@/entities/location/review_report.entity';
import { TBPayment } from '@/entities/payment.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { NotificationDataModule } from './notification-data.module';
import { OtpModule } from './OTP.module';
import { UserModule } from './user.module';
import { LocationController } from '@/controllers/admin/location.controller';
import { LocationModule } from './location.module';
import { LocationReviewModule } from './location-review.module';
import { LocationService } from '@/services/admin/location.service';

@Module({
  imports: [
    UserModule,
    LocationModule,
    LocationReviewModule,
    NotificationDataModule,
    OtpModule,
    TypeOrmModule.forFeature([
      TBBooking,
      TBLocation,
      TBLocationType,
      TBLocationReview,
      TBReviewReport,
      TBPayment,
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
    AdminModerationController,
    AdminPayoutController,
  ],
  providers: [
    OwnerService,
    LocationService,
    ReportService,
    AdminUserService,
    AdminModerationService,
    PayoutService,
  ],
})
export class AdminModule {}
