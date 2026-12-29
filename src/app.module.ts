import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { dataSourceOptions } from './data-source';
import { AuthModule } from './modules/auth.module';
import { LocationModule } from './modules/location.module';
import { LocationReviewModule } from './modules/location-review.module';
import { LocationQuestionModule } from './modules/location-question.module';
import { LocationUnlockModule } from './modules/location-unlock.module';
import { UserModule } from './modules/user.module';
import { AdminModule } from './modules/admin.module';
import { NotificationModule } from './modules/notification.module';
import { CloudinaryModule } from './modules/cloudinary.module';
import { ServiceModule } from './modules/service.module';
import { JwtAuthGuard } from './common/jwt/jwt.guard';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AppExceptionFilter } from './common/filters/app-exception.filter';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { OtpModule } from './modules/OTP.module';
import { BookingModule } from './modules/booking.module';
import { RolesGuard } from './common/guards/role.guard';
import { ScheduleModule } from '@nestjs/schedule';
import { MailModule } from './modules/mail.module';
import { PaymentModule } from './modules/payment.module';
import { BookingProcessModule } from './modules/bookingProcess.module';
import { SupportModule } from './modules/support.module';
import { addTransactionalDataSource } from 'typeorm-transactional';
import { DataSource } from 'typeorm';
import { OwnerModule } from './modules/owner.module';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { THROTTLER_OPTIONS } from './common/throttle.config';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // One listener per open stream: more than 10 is normal, not a leak.
    EventEmitterModule.forRoot({ maxListeners: 0 }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot(THROTTLER_OPTIONS),
    TypeOrmModule.forRootAsync({
      useFactory: () => dataSourceOptions,
      dataSourceFactory: (options) => {
        if (!options) {
          throw new Error('Invalid options passed');
        }
        // Bọc DataSource bằng addTransactionalDataSource
        return Promise.resolve(
          addTransactionalDataSource(new DataSource(options)),
        );
      },
    }),

    AuthModule,
    LocationModule,
    LocationReviewModule,
    LocationQuestionModule,
    LocationUnlockModule,
    UserModule,
    AdminModule,
    OwnerModule,
    NotificationModule,
    PaymentModule,
    CloudinaryModule,
    ServiceModule,
    OtpModule,
    BookingModule,
    BookingProcessModule,
    SupportModule,
    MailModule,
  ],
  controllers: [],
  providers: [
    {
      provide: APP_FILTER,
      useClass: AppExceptionFilter,
    },
    // First, so blocked requests never reach the token lookup in the DB.
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
