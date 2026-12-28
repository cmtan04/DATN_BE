import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LocationController } from '@/controllers/owner/location.controller';
import { OwnerBookingController } from '@/controllers/owner/owner-booking.controller';
import { OwnerPayoutController } from '@/controllers/owner/owner-payout.controller';
import { OwnerReportController } from '@/controllers/owner/owner-report.controller';
import { LocationService } from '@/services/owner/location.service';
import { OwnerBookingService } from '@/services/owner/owner-booking.service';
import { PayoutService } from '@/services/payout.service';
import { ReportService } from '@/services/report.service';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBPayment } from '@/entities/payment.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { BookingProcessModule } from './bookingProcess.module';
import { LocationModule } from './location.module';
import { NotificationDataModule } from './notification-data.module';

@Module({
  imports: [
    BookingProcessModule,
    LocationModule,
    NotificationDataModule,
    TypeOrmModule.forFeature([
      TBBooking,
      TBLocation,
      TBPayment,
      TBRefundRequest,
      TBUserDefault,
      TBOwnerApplication,
    ]),
  ],
  controllers: [
    LocationController,
    OwnerBookingController,
    OwnerReportController,
    OwnerPayoutController,
  ],
  providers: [
    LocationService,
    OwnerBookingService,
    ReportService,
    PayoutService,
  ],
})
export class OwnerModule {}
