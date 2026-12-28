import { Injectable } from '@nestjs/common';
import { BookingType } from '@/assets/enum/payment.enum';
import { calculateDurationHours, getDateRange } from '@/utils/date.util';
import { appError } from '@common/errors/app-error';

@Injectable()
export class PaymentPricingService {
  public calculateLocationAmount(
    price: number,
    startDate: Date | string,
    endDate: Date | string,
    roomNumber: number,
    options?: {
      bookingType?: BookingType;
      hourlyPrice?: number | null;
      nightlyPrice?: number | null;
      startTime?: Date | string | null;
      endTime?: Date | string | null;
    },
  ): number {
    const bookingType = options?.bookingType ?? BookingType.NIGHTLY;

    if (bookingType === BookingType.HOURLY) {
      const unitPrice = Number(options?.hourlyPrice);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        throw appError('BOOKING_HOURLY_PRICE_INVALID');
      }
      if (!options?.startTime || !options?.endTime) {
        throw appError('BOOKING_HOURS_INVALID');
      }
      const hours = Math.ceil(
        calculateDurationHours(
          new Date(options.startTime),
          new Date(options.endTime),
        ),
      );
      if (!Number.isFinite(hours) || hours <= 0) {
        throw appError('BOOKING_HOURS_INVALID');
      }
      return unitPrice * hours * roomNumber * 0.15;
    }

    const numPrice = Number(options?.nightlyPrice ?? price);
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      throw appError('BOOKING_NIGHTLY_PRICE_INVALID');
    }

    const date = getDateRange(startDate, endDate);
    if (date.length <= 0) {
      throw appError('BOOKING_DATES_INVALID');
    }

    return numPrice * date.length * roomNumber * 0.15;
  }
}
