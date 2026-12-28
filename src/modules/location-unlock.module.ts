import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminUnlockController } from '@/controllers/admin/admin-unlock.controller';
import { OwnerUnlockController } from '@/controllers/owner/owner-unlock.controller';
import { TBLocationUnlockRequest } from '@/entities/location/location_unlock_request.entity';
import { LocationUnlockRepository } from '@/repositories/location-unlock.repository';
import { LocationUnlockService } from '@/services/location-unlock.service';
import { NotificationDataModule } from './notification-data.module';

@Module({
  imports: [
    NotificationDataModule,
    TypeOrmModule.forFeature([TBLocationUnlockRequest]),
  ],
  controllers: [OwnerUnlockController, AdminUnlockController],
  providers: [LocationUnlockService, LocationUnlockRepository],
  exports: [LocationUnlockRepository],
})
export class LocationUnlockModule {}
