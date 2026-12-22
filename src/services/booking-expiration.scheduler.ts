import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BookingProcessService } from './bookingProcess.service';

@Injectable()
export class BookingExpirationScheduler {
  private expiring = false;

  constructor(private readonly bookings: BookingProcessService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleExpiredBookings(): Promise<void> {
    // A locked booking can hold a run up for longer than a minute.
    if (this.expiring) return;
    this.expiring = true;
    try {
      await this.bookings.handleExpiredBookings();
    } finally {
      this.expiring = false;
    }
    await this.bookings.retryPaymentLinkClosures();
  }
}
