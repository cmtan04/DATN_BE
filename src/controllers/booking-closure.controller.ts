import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Audience } from '@/common/decorators/audience.decorator';
import { User } from '@/common/decorators/user.decorator';
import { ArrivalClaimDto } from '@/dtos/booking-closure.dto';
import { BookingClosureService } from '@/services/booking-closure.service';

@ApiTags('Booking')
@ApiBearerAuth()
@Controller('booking')
export class BookingClosureController {
  constructor(private readonly closure: BookingClosureService) {}

  @Post(':bookingCode/arrival-claim')
  @HttpCode(200)
  @Audience('client')
  @ApiOperation({ summary: 'Object to a no-show: the guest did arrive' })
  @ApiResponse({ status: 404, description: 'Not a booking of this customer' })
  @ApiResponse({ status: 409, description: 'No longer waiting for the guest' })
  public async claimArrival(
    @User('id') userId: number,
    @Param('bookingCode') bookingCode: string,
    @Body() { note }: ArrivalClaimDto,
  ) {
    return await this.closure.claimArrival(userId, bookingCode, note);
  }
}
