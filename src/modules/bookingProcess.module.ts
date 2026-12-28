import { BookingExpirationScheduler } from '@/services/booking-expiration.scheduler';
import { Module } from '@nestjs/common';
import { NotificationDataModule } from './notification-data.module';
import { BookingProcessController } from '@/controllers/bookingProcess.controller';
import { BookingClosureController } from '@/controllers/booking-closure.controller';
import { BookingClosureService } from '@/services/booking-closure.service';
import { BookingProcessService } from '@/services/bookingProcess.service';
import { BookingModule } from './booking.module';
import { PaymentModule } from './payment.module';
import { PayOSModule } from './payOS.module';
import { AuthModule } from './auth.module';
import { UserModule } from './user.module';

@Module({
  imports: [
    BookingModule,
    PaymentModule,
    PayOSModule,
    AuthModule,
    UserModule,
    NotificationDataModule,
  ],
  controllers: [BookingProcessController, BookingClosureController],
  providers: [
    BookingProcessService,
    BookingClosureService,
    BookingExpirationScheduler,
  ],
  exports: [BookingProcessService, BookingClosureService],
})
export class BookingProcessModule {}
