import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@/assets/enum/user.enum';
import { Role } from '@/common/decorators/role.decorator';
import { Audience } from '@/common/decorators/audience.decorator';
import { User } from '@/common/decorators/user.decorator';
import { BookingClosureService } from '@/services/booking-closure.service';
import { OwnerBookingService } from '@/services/owner/owner-booking.service';
import {
  GetOwnerBookingsQueryDto,
  GetOwnerCalendarQueryDto,
  GetOwnerCustomersQueryDto,
} from '@/dtos/owner/owner-booking.dto';

@ApiTags('Owner Bookings & Calendar')
@ApiBearerAuth()
@Controller('owner')
@Role(UserRole.OWNER)
@Audience('cms')
export class OwnerBookingController {
  constructor(
    private readonly ownerBookingService: OwnerBookingService,
    private readonly closure: BookingClosureService,
  ) {}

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

  @Post('bookings/:bookingCode/no-show')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Report within 24 hours of check-out that the guest never came',
  })
  public async reportNoShow(
    @User('id') ownerId: number,
    @Param('bookingCode') bookingCode: string,
  ) {
    return await this.closure.reportNoShow(ownerId, bookingCode);
  }

  @Get('customers')
  @ApiOperation({ summary: 'Guests who booked, with their booking totals' })
  public async getOwnerCustomers(
    @User('id') ownerId: number,
    @Query() query: GetOwnerCustomersQueryDto,
  ) {
    return await this.ownerBookingService.getOwnerCustomers(ownerId, query);
  }

  @Get('calendar')
  public async getOwnerCalendar(
    @User('id') ownerId: number,
    @Query() query: GetOwnerCalendarQueryDto,
  ) {
    return await this.ownerBookingService.getOwnerCalendar(ownerId, query);
  }
}
