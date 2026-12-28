import { Module } from '@nestjs/common';
import { NotificationDataModule } from './notification-data.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from '@/controllers/auth.controller';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { AuthService } from '@/services/auth.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from '@/common/jwt/jwt.strategy';
import { StreamAuthService } from '@/common/jwt/stream-auth.service';
import { AccountUnlockModule } from './account-unlock.module';
import { OtpModule } from './OTP.module';
import { TBTokenBlacklist } from '@/entities/token_blacklist.entity';

@Module({
  imports: [
    AccountUnlockModule,
    NotificationDataModule,
    ConfigModule,
    PassportModule,
    OtpModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: {
          expiresIn: '1d',
        },
      }),
    }),
    TypeOrmModule.forFeature([TBUserDefault, TBTokenBlacklist]),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, StreamAuthService],
  exports: [AuthService, JwtModule, StreamAuthService, OtpModule],
})
export class AuthModule {}
