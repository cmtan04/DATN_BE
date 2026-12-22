import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BookingProcessService } from './bookingProcess.service';

@Injectable()
export class BookingExpirationScheduler {
  constructor(private readonly bookings: BookingProcessService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleExpiredBookings(): Promise<void> {
    await this.bookings.handleExpiredBookings();
    await this.bookings.retryPaymentLinkClosures();
  }
}
