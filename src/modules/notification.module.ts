import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  FcmNotificationGateway,
  NotificationPushService,
} from '@/services/notification-push.service';
import { NotificationController } from '@/controllers/notification.controller';
import { NotificationService } from '@/services/notification.service';
import { AuthModule } from './auth.module';
import { NotificationDataModule } from './notification-data.module';

@Module({
  imports: [AuthModule, ConfigModule, NotificationDataModule],
  controllers: [NotificationController],
  providers: [
    NotificationService,
    FcmNotificationGateway,
    NotificationPushService,
  ],
  exports: [NotificationService],
})
export class NotificationModule {}
