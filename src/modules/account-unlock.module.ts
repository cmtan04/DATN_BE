import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminAccountUnlockController } from '@/controllers/admin/admin-account-unlock.controller';
import { TBAccountUnlockRequest } from '@/entities/user/account_unlock_request.entity';
import { AccountUnlockRepository } from '@/repositories/account-unlock.repository';
import { AccountUnlockService } from '@/services/account-unlock.service';
import { NotificationDataModule } from './notification-data.module';

@Module({
  imports: [
    NotificationDataModule,
    TypeOrmModule.forFeature([TBAccountUnlockRequest]),
  ],
  controllers: [AdminAccountUnlockController],
  providers: [AccountUnlockService, AccountUnlockRepository],
  exports: [AccountUnlockService],
})
export class AccountUnlockModule {}
