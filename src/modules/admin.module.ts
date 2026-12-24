import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OwnerController } from '@/controllers/admin/owner.controller';
import { AdminPayoutController } from '@/controllers/admin/admin-payout.controller';
import { AdminTransferController } from '@/controllers/admin/admin-transfer.controller';
import { AdminReportController } from '@/controllers/admin/admin-report.controller';
import { AdminUserController } from '@/controllers/admin/admin-user.controller';
import { AdminBookingController } from '@/controllers/admin/admin-booking.controller';
import { AdminModerationController } from '@/controllers/admin/admin-moderation.controller';
import { OwnerService } from '@/services/admin/owner.service';
import { OwnerRevocationService } from '@/services/admin/owner-revocation.service';
import { PayoutService } from '@/services/payout.service';
import { BankTransferService } from '@/services/bank-transfer.service';
import { BankTransferScheduler } from '@/services/bank-transfer.scheduler';
import { ReportService } from '@/services/report.service';
import { AdminUserService } from '@/services/admin/admin-user.service';
import { AdminBookingService } from '@/services/admin/admin-booking.service';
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
import { AccountUnlockModule } from './account-unlock.module';
import { BookingProcessModule } from './bookingProcess.module';
import { NotificationDataModule } from './notification-data.module';
import { PayOSModule } from './payOS.module';
import { OtpModule } from './OTP.module';
import { UserModule } from './user.module';
import { LocationController } from '@/controllers/admin/location.controller';
import { LocationModule } from './location.module';
import { LocationUnlockModule } from './location-unlock.module';
import { LocationReviewModule } from './location-review.module';
import { LocationService } from '@/services/admin/location.service';

@Module({
  imports: [
    AccountUnlockModule,
    BookingProcessModule,
    UserModule,
    LocationModule,
    LocationReviewModule,
    LocationUnlockModule,
    NotificationDataModule,
    OtpModule,
    PayOSModule,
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
    AdminBookingController,
    // Before AdminPayoutController, whose `:id` would match approval-preview.
    AdminTransferController,
    AdminPayoutController,
  ],
  providers: [
    OwnerService,
    OwnerRevocationService,
    LocationService,
    ReportService,
    AdminUserService,
    AdminModerationService,
    AdminBookingService,
    PayoutService,
    BankTransferService,
    BankTransferScheduler,
  ],
})
export class AdminModule {}
