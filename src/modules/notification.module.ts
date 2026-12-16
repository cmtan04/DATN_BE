import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationController } from '@/controllers/notification.controller';
import { TBNotification } from '@/entities/notifications.entity';
import { TBUserDeviceToken } from '@/entities/user_device_token.entity';
import { NotificationRepository } from '@/repositories/notification.repository';
import { NotificationService } from '@/services/notification.service';
import { AuthModule } from './auth.module';
import { UserModule } from './user.module';

@Module({
  imports: [
    AuthModule,
    UserModule,
    TypeOrmModule.forFeature([TBNotification, TBUserDeviceToken]),
  ],
  controllers: [NotificationController],
  providers: [NotificationService, NotificationRepository],
  exports: [NotificationService],
})
export class NotificationModule {}
