import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TBNotification } from '@/entities/notifications.entity';
import { TBUserDeviceToken } from '@/entities/user_device_token.entity';
import { NotificationRepository } from '@/repositories/notification.repository';
import { NotificationWriter } from '@/services/notification-writer.service';
import { TransactionEmailService } from '@/services/transaction-email.service';
import { MailModule } from './mail.module';

@Module({
  imports: [
    MailModule,
    TypeOrmModule.forFeature([TBNotification, TBUserDeviceToken]),
  ],
  providers: [
    NotificationRepository,
    NotificationWriter,
    TransactionEmailService,
  ],
  exports: [
    NotificationRepository,
    NotificationWriter,
    TransactionEmailService,
  ],
})
export class NotificationDataModule {}
