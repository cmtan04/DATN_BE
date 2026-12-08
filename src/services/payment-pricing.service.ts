import { BadRequestException, Injectable } from '@nestjs/common';
import { BookingType } from '@/assets/enum/payment.enum';
import { calculateDurationHours, getDateRange } from '@/utils/date.util';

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
        throw new BadRequestException('Location hourlyPrice is invalid');
      }
      if (!options?.startTime || !options?.endTime) {
        throw new BadRequestException(
          'Khoảng thời gian đặt phòng theo giờ không hợp lệ',
        );
      }
      const hours = Math.ceil(
        calculateDurationHours(
          new Date(options.startTime),
          new Date(options.endTime),
        ),
      );
      if (!Number.isFinite(hours) || hours <= 0) {
        throw new BadRequestException(
          'Khoảng thời gian đặt phòng theo giờ không hợp lệ',
        );
      }
      return unitPrice * hours * roomNumber * 0.15;
    }

    const numPrice = Number(options?.nightlyPrice ?? price);
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      throw new BadRequestException('Location price is invalid');
    }

    const date = getDateRange(startDate, endDate);
    if (date.length <= 0) {
      throw new BadRequestException('Khoảng thời gian đặt phòng không hợp lệ');
    }

    return numPrice * date.length * roomNumber * 0.15;
  }
}
