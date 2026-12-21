import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LocationController } from '@/controllers/owner/location.controller';
import { OwnerBookingController } from '@/controllers/owner/owner-booking.controller';
import { LocationService } from '@/services/owner/location.service';
import { OwnerBookingService } from '@/services/owner/owner-booking.service';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBPayment } from '@/entities/payment.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { LocationModule } from './location.module';

@Module({
  imports: [
    LocationModule,
    TypeOrmModule.forFeature([
      TBBooking,
      TBLocation,
      TBPayment,
      TBRefundRequest,
    ]),
  ],
  controllers: [LocationController, OwnerBookingController],
  providers: [LocationService, OwnerBookingService],
})
export class OwnerModule {}
