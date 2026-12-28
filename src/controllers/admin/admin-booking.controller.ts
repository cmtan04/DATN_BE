import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@/assets/enum/user.enum';
import { Audience } from '@/common/decorators/audience.decorator';
import { Role } from '@/common/decorators/role.decorator';
import { User } from '@/common/decorators/user.decorator';
import {
  AdminBookingsQueryDto,
  AdminCancelBookingDto,
  NoShowDecisionDto,
} from '@/dtos/booking-closure.dto';
import { AdminBookingService } from '@/services/admin/admin-booking.service';
import { BookingClosureService } from '@/services/booking-closure.service';

@ApiTags('Admin Bookings')
@ApiBearerAuth()
@Controller('admin')
@Role(UserRole.ADMIN)
@Audience('cms')
export class AdminBookingController {
  constructor(
    private readonly bookings: AdminBookingService,
    private readonly closure: BookingClosureService,
  ) {}

  @Get('bookings')
  @ApiOperation({ summary: 'Find bookings; meta counts the open disputes' })
  public async getBookings(@Query() query: AdminBookingsQueryDto) {
    return await this.bookings.getBookings(query);
  }

  @Post('bookings/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel for the guest and refund the deposit' })
  public async cancel(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
    @Body() { reason }: AdminCancelBookingDto,
  ) {
    return await this.bookings.cancel(id, adminId, reason);
  }

  @Post('bookings/:id/no-show-decision')
  @HttpCode(200)
  @ApiOperation({ summary: 'Decide whether a disputed guest really stayed' })
  public async decide(
    @Param('id', ParseIntPipe) id: number,
    @User('id') adminId: number,
    @Body() payload: NoShowDecisionDto,
  ) {
    return await this.closure.decide(id, adminId, payload);
  }

  @Get('locations/:id/upcoming-bookings')
  @ApiOperation({ summary: 'What locking with cancelBookings would cancel' })
  public async getUpcoming(@Param('id', ParseIntPipe) id: number) {
    return await this.bookings.getUpcoming(id);
  }
}
