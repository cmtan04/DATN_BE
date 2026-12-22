import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BookingClosureService } from './booking-closure.service';
import { BookingProcessService } from './bookingProcess.service';

@Injectable()
export class BookingExpirationScheduler {
  private expiring = false;
  private closing = false;
  private closingLinks = false;

  constructor(
    private readonly bookings: BookingProcessService,
    private readonly closure: BookingClosureService,
  ) {}

  /** Its own timer: the job below may wait for payOS. */
  @Cron(CronExpression.EVERY_MINUTE)
  async closeDueBookings(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    try {
      await this.closure.closeDueBookings();
    } finally {
      this.closing = false;
    }
  }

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
    if (this.closingLinks) return;
    this.closingLinks = true;
    try {
      await this.bookings.retryPaymentLinkClosures();
    } finally {
      this.closingLinks = false;
    }
  }
}
