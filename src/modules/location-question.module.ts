import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminQuestionController } from '@/controllers/admin/admin-question.controller';
import { LocationQuestionController } from '@/controllers/location-question.controller';
import { OwnerQuestionController } from '@/controllers/owner/owner-question.controller';
import { TBLocationQuestion } from '@/entities/location/location_question.entity';
import { LocationQuestionRepository } from '@/repositories/location-question.repository';
import { LocationQuestionService } from '@/services/location-question.service';
import { LocationModule } from './location.module';
import { NotificationDataModule } from './notification-data.module';

@Module({
  imports: [
    LocationModule,
    NotificationDataModule,
    TypeOrmModule.forFeature([TBLocationQuestion]),
  ],
  controllers: [
    LocationQuestionController,
    OwnerQuestionController,
    AdminQuestionController,
  ],
  providers: [LocationQuestionService, LocationQuestionRepository],
})
export class LocationQuestionModule {}
