import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@/assets/enum/user.enum';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { User } from '@/common/decorators/user.decorator';
import { OwnerBookingService } from '@/services/owner/owner-booking.service';
import {
  GetOwnerBookingsQueryDto,
  GetOwnerCalendarQueryDto,
} from '@/dtos/owner/owner-booking.dto';

@ApiTags('Owner Bookings & Calendar')
@ApiBearerAuth()
@Controller('owner')
@Role(UserRole.OWNER)
@Audience('cms')
export class OwnerBookingController {
  constructor(private readonly ownerBookingService: OwnerBookingService) {}

  @Get('bookings')
  public async getOwnerBookings(
    @User('id') ownerId: number,
    @Query() query: GetOwnerBookingsQueryDto,
  ) {
    return await this.ownerBookingService.getOwnerBookings(ownerId, query);
  }

  @Get('bookings/:bookingCode')
  public async getOwnerBookingDetail(
    @User('id') ownerId: number,
    @Param('bookingCode') bookingCode: string,
  ) {
    return await this.ownerBookingService.getOwnerBookingDetail(
      ownerId,
      bookingCode,
    );
  }

  @Get('calendar')
  public async getOwnerCalendar(
    @User('id') ownerId: number,
    @Query() query: GetOwnerCalendarQueryDto,
  ) {
    return await this.ownerBookingService.getOwnerCalendar(ownerId, query);
  }
}
