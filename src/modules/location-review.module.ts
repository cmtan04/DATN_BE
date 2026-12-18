import { Module } from '@nestjs/common';
import { NotificationDataModule } from './notification-data.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBBooking } from '@/entities/booking.entity';
import { LocationReviewController } from '@/controllers/location-review.controller';
import { LocationReviewService } from '@/services/location-review.service';
import { LocationReviewRepository } from '@/repositories/location-review.repository';

@Module({
  imports: [
    NotificationDataModule,
    TypeOrmModule.forFeature([TBLocationReview, TBLocation, TBBooking]),
  ],
  controllers: [LocationReviewController],
  providers: [LocationReviewService, LocationReviewRepository],
  exports: [LocationReviewService, LocationReviewRepository],
})
export class LocationReviewModule {}
