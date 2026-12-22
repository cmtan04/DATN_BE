import { Module } from '@nestjs/common';
import { NotificationDataModule } from './notification-data.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserController } from '@/controllers/user.controller';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { UserRepository } from '@/repositories/user.repository';
import { UserService } from '@/services/user.service';
import { AuthModule } from './auth.module';
import { OtpModule } from './OTP.module';

@Module({
  imports: [
    NotificationDataModule,
    TypeOrmModule.forFeature([
      TBUserDefault,
      TBUserProfile,
      TBOwnerApplication,
    ]),
    AuthModule,
    OtpModule,
  ],
  controllers: [UserController],
  providers: [UserService, UserRepository],
  exports: [UserService, UserRepository],
})
export class UserModule {}
