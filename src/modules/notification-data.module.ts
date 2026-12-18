import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TBNotification } from '@/entities/notifications.entity';
import { TBUserDeviceToken } from '@/entities/user_device_token.entity';
import { NotificationRepository } from '@/repositories/notification.repository';
import { NotificationWriter } from '@/services/notification-writer.service';

@Module({
  imports: [TypeOrmModule.forFeature([TBNotification, TBUserDeviceToken])],
  providers: [NotificationRepository, NotificationWriter],
  exports: [NotificationRepository, NotificationWriter],
})
export class NotificationDataModule {}
