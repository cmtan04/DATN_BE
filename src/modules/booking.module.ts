import { HoldSlotCacheService } from '@/services/hold-slot-cache.service';
import { Module } from '@nestjs/common';
import { NotificationDataModule } from './notification-data.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingController } from '@/controllers/booking.controller';
import { BookingService } from '@/services/booking.service';
import { BookingRepository } from '@/repositories/booking.repository';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocationAvailability } from '@/entities/location_availability.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { LocationModule } from './location.module';

@Module({
  imports: [
    NotificationDataModule,
    TypeOrmModule.forFeature([TBBooking, TBLocationAvailability, TBLocation]),
    LocationModule,
  ],
  controllers: [BookingController],
  providers: [BookingService, BookingRepository, HoldSlotCacheService],
  exports: [BookingService, BookingRepository, HoldSlotCacheService],
})
export class BookingModule {}
