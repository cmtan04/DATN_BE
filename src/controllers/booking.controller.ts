import { Controller, Get, Query, Post, Body } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { BookingService } from '@/services/booking.service';
import {
  CreateBookingRequestDto,
  CreateBookingResponseDto,
  GetAvailableRoomsRequestDto,
  GetAvailableRoomsResponseDto,
  GetUserBookingsRequestDto,
  GetUserBookingsResponseDto,
} from '@/dtos/booking.dto';
import { Audience } from '@/common/decorators/audience.decorator';
import { Public } from '@/common/decorators/public.decorator';
import { User } from '@/common/decorators/user.decorator';

@ApiTags('Booking')
@Controller('booking')
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Get('available-rooms')
  @Public()
  @ApiOperation({
    summary: 'Check real-time room availability and estimated rental cost',
  })
  @ApiResponse({ status: 200, type: GetAvailableRoomsResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Invalid/past time range, below minHours, or unsupported mode',
  })
  @ApiResponse({
    status: 404,
    description: 'Location not found, inactive, or locked',
  })
  public async getAvailableRooms(
    @Query() payload: GetAvailableRoomsRequestDto,
  ): Promise<GetAvailableRoomsResponseDto> {
    return await this.bookingService.getAvailableRooms(payload);
  }

  @Get('me')
  @Audience('client')
  @ApiOperation({
    summary: 'List the customer’s bookings with payment and refund history',
  })
  @ApiResponse({ status: 200, type: GetUserBookingsResponseDto })
  public async getUserBookings(
    @User('id') userId: number,
    @Query() query: GetUserBookingsRequestDto,
  ): Promise<GetUserBookingsResponseDto> {
    return await this.bookingService.getUserBookings(userId, query);
  }

  @Post()
  @Audience('client')
  @ApiOperation({
    summary:
      'Create a server-priced booking and hold room inventory for 10 minutes',
  })
  @ApiResponse({ status: 201, type: CreateBookingResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Invalid booking window, pricing, or unavailable rooms',
  })
  @ApiResponse({
    status: 403,
    description: 'Self-booking or wrong token audience',
  })
  @ApiResponse({ status: 404, description: 'Location unavailable' })
  public async createBooking(
    @User('id') userId: number,
    @Body() payload: CreateBookingRequestDto,
  ): Promise<CreateBookingResponseDto> {
    return await this.bookingService.createBooking(userId, payload);
  }
}
