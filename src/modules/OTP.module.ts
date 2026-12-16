import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TBOTP } from '@/entities/otp.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { AuthRepository } from '@/repositories/auth.repository';
import { OtpRepository } from '@/repositories/otp.repository';
import { OwnerApplicationRepository } from '@/repositories/owner-application.repository';
import { OtpService } from '@/services/OTP.service';
import { OtpController } from '@/controllers/OTP.controller';
import { MailModule } from './mail.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      TBOTP,
      TBUserDefault,
      TBUserProfile,
      TBOwnerApplication,
    ]),
    MailModule,
  ],
  providers: [
    OtpService,
    OtpRepository,
    AuthRepository,
    OwnerApplicationRepository,
  ],
  controllers: [OtpController],
  exports: [OtpService, AuthRepository, OwnerApplicationRepository],
})
export class OtpModule {}
