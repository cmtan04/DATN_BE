import {
  Controller,
  Get,
  Query,
  Post,
  Body,
  Param,
  HttpCode,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { BookingService } from '@/services/booking.service';
import {
  BookingTicketResponseDto,
  CheckInBookingRequestDto,
  CheckInOutResponseDto,
  CompleteBookingRequestDto,
  CreateBookingRequestDto,
  CreateBookingResponseDto,
  GetAvailableRoomsPreviewRequestDto,
  GetAvailableRoomsPreviewResponseDto,
  GetAvailableRoomsRequestDto,
  GetAvailableRoomsResponseDto,
  GetUserBookingsRequestDto,
  GetUserBookingsResponseDto,
} from '@/dtos/booking.dto';
import { UserRole } from '@/assets/enum/user.enum';
import { Audience } from '@/common/decorators/audience.decorator';
import { Public } from '@/common/decorators/public.decorator';
import { Role } from '@/common/decorators/role.decorator';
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

  @Get('available-rooms/preview')
  @Public()
  @ApiOperation({
    summary: 'Rooms free on each of the next nights or hours, in one request',
  })
  @ApiResponse({ status: 200, type: GetAvailableRoomsPreviewResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Invalid range, below minHours, or unsupported mode',
  })
  @ApiResponse({
    status: 404,
    description: 'Location not found, inactive, or locked',
  })
  public async getAvailableRoomsPreview(
    @Query() payload: GetAvailableRoomsPreviewRequestDto,
  ): Promise<GetAvailableRoomsPreviewResponseDto> {
    return await this.bookingService.getAvailableRoomsPreview(payload);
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

  @Get(':bookingCode/ticket')
  @Audience('client')
  @ApiOperation({
    summary: 'Get signed digital QR ticket for a confirmed/checked-in booking',
  })
  @ApiResponse({ status: 200, type: BookingTicketResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Booking not eligible for QR ticket',
  })
  @ApiResponse({ status: 404, description: 'Booking not found or not owned' })
  public async getBookingTicket(
    @User('id') userId: number,
    @Param('bookingCode') bookingCode: string,
  ): Promise<BookingTicketResponseDto> {
    return await this.bookingService.getBookingTicket(userId, bookingCode);
  }

  @Post('check-in')
  @HttpCode(200)
  @Role(UserRole.OWNER)
  @Audience('cms')
  @ApiOperation({
    summary: 'Verify QR ticket or booking code and check in a guest (Owner)',
  })
  @ApiResponse({ status: 200, type: CheckInOutResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid QR or booking status' })
  @ApiResponse({
    status: 403,
    description: 'Not location owner or wrong audience',
  })
  @ApiResponse({ status: 404, description: 'Booking not found' })
  @ApiResponse({ status: 409, description: 'Already checked in' })
  public async checkInBooking(
    @User('id') ownerId: number,
    @Body() payload: CheckInBookingRequestDto,
  ): Promise<CheckInOutResponseDto> {
    return await this.bookingService.checkInBooking(ownerId, payload);
  }

  @Post('complete')
  @HttpCode(200)
  @Role(UserRole.OWNER)
  @Audience('cms')
  @ApiOperation({
    summary: 'Confirm guest check-out and mark booking completed (Owner)',
  })
  @ApiResponse({ status: 200, type: CheckInOutResponseDto })
  @ApiResponse({ status: 400, description: 'Booking not checked in' })
  @ApiResponse({
    status: 403,
    description: 'Not location owner or wrong audience',
  })
  @ApiResponse({ status: 404, description: 'Booking not found' })
  @ApiResponse({ status: 409, description: 'Already completed' })
  public async completeBooking(
    @User('id') ownerId: number,
    @Body() payload: CompleteBookingRequestDto,
  ): Promise<CheckInOutResponseDto> {
    return await this.bookingService.completeBooking(ownerId, payload);
  }
}
