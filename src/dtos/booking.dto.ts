import {
  BookingStatus,
  BookingType,
  NoShowState,
  PaymentStatus,
  RefundStatus,
} from '@/assets/enum/payment.enum';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsAfter, Trim } from '@/common/validators/validators';
import { RECEIVING_BANK_BINS } from '@/utils/vietqr-bank.util';

export class BookingTimeRangeDto {
  @ApiPropertyOptional({
    description: 'Hinh thuc thue',
    enum: BookingType,
    default: BookingType.NIGHTLY,
    example: BookingType.NIGHTLY,
  })
  @IsOptional()
  @IsEnum(BookingType)
  bookingType?: BookingType = BookingType.NIGHTLY;

  @ApiPropertyOptional({ description: 'Ngay bat dau', example: '2030-01-31' })
  @ValidateIf(
    (o: { bookingType?: BookingType }) =>
      (o.bookingType ?? BookingType.NIGHTLY) === BookingType.NIGHTLY,
  )
  @Type(() => Date)
  @IsDate()
  @IsNotEmpty()
  startDate?: Date;

  @ApiPropertyOptional({ description: 'Ngay ket thuc', example: '2030-02-01' })
  @ValidateIf(
    (o: { bookingType?: BookingType }) =>
      (o.bookingType ?? BookingType.NIGHTLY) === BookingType.NIGHTLY,
  )
  @Type(() => Date)
  @IsDate()
  @IsNotEmpty()
  @IsAfter('startDate', { message: 'Ngày kết thúc phải sau ngày bắt đầu' })
  endDate?: Date;

  @ApiPropertyOptional({
    description: 'Thoi diem bat dau (bat buoc khi thue HOURLY)',
    example: '2030-01-31T09:00:00.000Z',
  })
  @ValidateIf(
    (o: { bookingType?: BookingType }) => o.bookingType === BookingType.HOURLY,
  )
  @Type(() => Date)
  @IsDate()
  @IsNotEmpty()
  startTime?: Date;

  @ApiPropertyOptional({
    description: 'Thoi diem ket thuc (bat buoc khi thue HOURLY)',
    example: '2030-01-31T12:00:00.000Z',
  })
  @ValidateIf(
    (o: { bookingType?: BookingType }) => o.bookingType === BookingType.HOURLY,
  )
  @Type(() => Date)
  @IsDate()
  @IsNotEmpty()
  @IsAfter('startTime', { message: 'Giờ kết thúc phải sau giờ bắt đầu' })
  endTime?: Date;
}

export class GetAvailableRoomsRequestDto extends BookingTimeRangeDto {
  @ApiProperty({ description: 'ID dia diem', example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  locationId: number;

  @ApiPropertyOptional({
    description: 'So luong phong can kiem tra de tam tinh chi phi',
    default: 1,
    example: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  roomCount?: number = 1;
}

export class GetAvailableRoomsResponseDto {
  @ApiProperty({ description: 'So phong con trong kha dung', example: 3 })
  availableRooms: number;

  @ApiProperty({
    description: 'Hinh thuc thue ap dung',
    enum: BookingType,
    example: BookingType.NIGHTLY,
  })
  bookingType: BookingType;

  @ApiProperty({ description: 'Don gia ap dung (VND)', example: 800000 })
  unitPrice: number;

  @ApiProperty({
    description: 'So don vi thoi gian (gio hoac dem)',
    example: 2,
  })
  durationUnits: number;

  @ApiProperty({ description: 'So phong dung de tam tinh chi phi', example: 1 })
  roomCount: number;

  @ApiProperty({ description: 'Tong chi phi tam tinh (VND)', example: 1600000 })
  estimatedTotal: number;

  @ApiProperty({ description: 'Tien coc 15% lam tron VND', example: 240000 })
  depositAmount: number;
}

export class GetAvailableRoomsPreviewRequestDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  locationId: number;

  @ApiProperty({ enum: BookingType, example: BookingType.NIGHTLY })
  @IsEnum(BookingType)
  bookingType: BookingType;

  @ApiProperty({
    description: 'First night (date), or start of the first hour (date time)',
    example: '2030-01-31',
  })
  @Type(() => Date)
  @IsDate()
  from: Date;

  @ApiProperty({
    description: 'Windows to preview, one per night or per hour',
    minimum: 1,
    maximum: 60,
    example: 14,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  count: number;

  @ApiPropertyOptional({
    description: 'HOURLY only: length of each window, at least minHours',
    default: 1,
    maximum: 24,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  hours?: number = 1;
}

export class GetAvailableRoomsPreviewResponseDto {
  @ApiProperty({
    description: 'Rooms free in each window, in order; 0 once it is past',
    type: [Number],
    example: [3, 3, 0],
  })
  availableRooms: number[];
}

export class CreateBookingRequestDto extends BookingTimeRangeDto {
  @ApiProperty({ description: 'ID dia diem', example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  locationId: number;

  @ApiProperty({ description: 'So phong da dat', example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  roomNumber: number;

  @ApiPropertyOptional({
    description: 'Legacy field. The server calculates the total.',
    example: 500000,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  totalAmount?: number;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @ApiPropertyOptional({ description: 'Don vi tien te', example: 'vnd' })
  @IsOptional()
  @IsIn(['vnd', 'VND'])
  currency?: string;
}

export class ConfirmBookingRequestDto extends CreateBookingRequestDto {}

export class CreateBookingResponseDto {
  @ApiProperty()
  id: number;
  @ApiPropertyOptional({ nullable: true, type: String })
  note?: string | null;
  @ApiProperty()
  depositAmount: number;
  @ApiProperty()
  holdExpiresAt: Date;
  @ApiProperty()
  bookingCode: string;
  @ApiProperty({ enum: BookingType })
  bookingType: BookingType;
  @ApiProperty()
  locationId: number;
  @ApiProperty()
  startDate: Date;
  @ApiProperty()
  endDate: Date;
  @ApiPropertyOptional({ nullable: true, type: Date })
  startTime?: Date | null;
  @ApiPropertyOptional({ nullable: true, type: Date })
  endTime?: Date | null;
  @ApiProperty()
  roomNumber: number;
  @ApiProperty({ enum: BookingStatus })
  status: BookingStatus;
  @ApiProperty()
  totalAmount: number;
  @ApiProperty()
  currency: string;
}

export class ConfirmBookingResponseDto extends CreateBookingResponseDto {}

export class CancelBookingRequestDto {
  @ApiProperty({ description: 'Mã đặt phòng', example: 'BK123456' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  bookingCode: string;

  @ApiProperty({
    description: 'Lý do hủy',
    example: 'Thay đổi kế hoạch',
    required: false,
  })
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiProperty({
    description: 'Mã ngân hàng nhận refund, lấy từ GET /banks',
    example: '970422',
    required: false,
  })
  @IsOptional()
  @IsIn(RECEIVING_BANK_BINS, { message: 'Ngân hàng không hợp lệ' })
  bankBin?: string;

  @ApiProperty({
    description: 'Tên ngân hàng nhận refund, khi không gửi bankBin',
    example: 'MBBank',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  bankName?: string;

  @ApiProperty({
    description: 'Số tài khoản nhận refund',
    example: '0123456789',
  })
  @IsOptional()
  @IsString()
  accountNumber?: string;

  @ApiProperty({
    description: 'Tên chủ tài khoản nhận refund',
    example: 'NGUYEN VAN A',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  accountHolder?: string;
}

export class UpdateRefundAccountDto {
  @ApiProperty({ example: 'BK123456' })
  @IsString()
  @IsNotEmpty()
  bookingCode: string;

  @ApiProperty({ description: 'From GET /banks', example: '970422' })
  @IsIn(RECEIVING_BANK_BINS, { message: 'Ngân hàng không hợp lệ' })
  bankBin: string;

  @ApiProperty({ example: '0123456789' })
  @IsString()
  @IsNotEmpty()
  accountNumber: string;

  @ApiProperty({ example: 'NGUYEN VAN A' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  accountHolder: string;
}

export class CancelBookingResponseDto {
  @ApiProperty({ description: 'Mã đặt phòng', example: 'BK123456' })
  bookingCode: string;

  @ApiProperty({
    description: 'Trạng thái booking sau khi hủy',
    example: BookingStatus.CANCELLED,
  })
  bookingStatus: BookingStatus;

  @ApiProperty({
    description: 'Trạng thái payment',
    enum: PaymentStatus,
    example: PaymentStatus.REFUND_PENDING,
  })
  paymentStatus: PaymentStatus;

  @ApiProperty({ description: 'Số tiền hoàn lại', example: 500000 })
  refundAmount: number;

  @ApiProperty({ description: 'Phí hủy booking', example: 0 })
  cancellationFee: number;

  @ApiProperty({ description: 'Tỷ lệ hoàn tiền (%)', example: 100 })
  refundPercentage: number;

  @ApiProperty({
    description: 'ID yêu cầu hoàn tiền (nếu có)',
    example: 1,
    required: false,
  })
  refundRequestId?: number | null;

  @ApiProperty({ description: 'Thông báo', example: 'Hủy booking thành công' })
  message: string;
}

export class GetUserBookingsRequestDto {
  @ApiProperty({ description: 'Số trang', example: 1, required: false })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiProperty({
    description: 'Số lượng bản ghi mỗi trang',
    example: 6,
    required: false,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 6;

  @ApiProperty({
    description: 'Trạng thái đặt phòng',
    example: 2,
    required: false,
    enum: BookingStatus,
  })
  @IsOptional()
  @Type(() => Number)
  @IsEnum(BookingStatus)
  status?: BookingStatus;

  @ApiProperty({
    description: 'Từ khóa tìm kiếm (tên KS, mã phòng)',
    example: 'Hotel',
    required: false,
  })
  @IsOptional()
  @IsString()
  search?: string;
}

export interface RawBookingData {
  holdExpiresAt: Date | null;
  paymentStatus: PaymentStatus | null;
  depositAmount: number | null;
  paidAt: Date | null;
  refundStatus: RefundStatus | null;
  refundAmount: number | null;
  refundAdminNote: string | null;
  cancelledBy: number | null;
  cancelReason: string | null;
  noShowState: NoShowState | null;
  noShowAt: Date | null;
  id: number;
  bookingCode: string;
  bookingType: BookingType;
  startDate: Date;
  endDate: Date;
  startTime?: Date | null;
  endTime?: Date | null;
  roomNumber: number;
  note: string;
  status: BookingStatus;
  totalAmount: number;
  currency: string;
  createdAt: Date;
  locationId: number;
  locationName: string;
  price: number;
  hourlyPrice?: number | null;
  nightlyPrice?: number | null;
  priceUnit: string;
  area: number;
  fullAddress: string;
  thumbnailUrl: string;
}

export class LocationSummaryDto {
  @ApiProperty()
  id: number;
  @ApiProperty()
  name: string;
  @ApiProperty()
  price: number;
  @ApiPropertyOptional({ nullable: true, type: Number })
  hourlyPrice?: number | null;
  @ApiPropertyOptional({ nullable: true, type: Number })
  nightlyPrice?: number | null;
  @ApiProperty()
  priceUnit: string;
  @ApiProperty()
  area: number;
  @ApiProperty()
  address: string;
  @ApiProperty()
  thumbnailUrl: string;
}

export class UserBookingItemDto {
  @ApiProperty({
    description: 'false when the customer cancelled or the hold expired',
  })
  cancelledByAdmin: boolean;
  @ApiProperty({ nullable: true, type: String })
  cancelReason: string | null;
  @ApiProperty({ enum: NoShowState, nullable: true })
  noShowState: NoShowState | null;
  @ApiProperty({
    nullable: true,
    type: Date,
    description: 'Answer before this with POST /booking/:code/arrival-claim',
  })
  guestDeadline: Date | null;
  @ApiProperty()
  canClaimArrival: boolean;
  @ApiProperty({ nullable: true, type: Date })
  holdExpiresAt: Date | null;
  @ApiProperty({ enum: PaymentStatus, nullable: true })
  paymentStatus: PaymentStatus | null;
  @ApiProperty({ nullable: true, type: Number })
  depositAmount: number | null;
  @ApiProperty({ nullable: true, type: Date })
  paidAt: Date | null;
  @ApiProperty({ enum: RefundStatus, nullable: true })
  refundStatus: RefundStatus | null;
  @ApiProperty({ nullable: true, type: Number })
  refundAmount: number | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Only set when refundStatus is REJECTED',
  })
  refundRejectReason: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Only set when refundStatus is NEEDS_BANK_INFO: call PUT /transactions/refund-account',
  })
  refundBankUpdateReason: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Admin contact, only set when refundStatus is REJECTED',
  })
  supportZalo: string | null;
  @ApiProperty()
  id: number;
  @ApiProperty()
  bookingCode: string;
  @ApiProperty({ enum: BookingType })
  bookingType: BookingType;
  @ApiProperty()
  startDate: Date;
  @ApiProperty()
  endDate: Date;
  @ApiPropertyOptional({ nullable: true, type: Date })
  startTime?: Date | null;
  @ApiPropertyOptional({ nullable: true, type: Date })
  endTime?: Date | null;
  @ApiProperty()
  roomNumber: number;
  @ApiPropertyOptional()
  note?: string;
  @ApiProperty({ enum: BookingStatus })
  status: BookingStatus;
  @ApiProperty()
  totalAmount: number;
  @ApiProperty()
  currency: string;
  @ApiProperty()
  createdAt: Date;
  @ApiProperty({ type: () => LocationSummaryDto })
  location: LocationSummaryDto;
}

export class GetUserBookingsMetaDto {
  @ApiProperty()
  page: number;
  @ApiProperty()
  limit: number;
  @ApiProperty()
  total: number;
  @ApiProperty()
  totalPages: number;
}

export class GetUserBookingsSummaryDto {
  @ApiProperty()
  allCount: number;
  @ApiProperty({ description: 'createdCount + awaitingPaymentCount' })
  pendingCount: number;
  @ApiProperty({ description: 'Bookings with status CREATED' })
  createdCount: number;
  @ApiProperty({ description: 'Bookings with status PENDING_PAYMENT' })
  awaitingPaymentCount: number;
  @ApiProperty()
  confirmedCount: number;
  @ApiProperty()
  checkedInCount: number;
  @ApiProperty()
  completedCount: number;
  @ApiProperty()
  cancelledCount: number;
  @ApiProperty()
  noShowCount: number;
}

export class GetUserBookingsResponseDto {
  @ApiProperty({ type: () => [UserBookingItemDto] })
  data: UserBookingItemDto[];
  @ApiProperty({ type: () => GetUserBookingsMetaDto })
  meta: GetUserBookingsMetaDto;
  @ApiProperty({ type: () => GetUserBookingsSummaryDto })
  summary: GetUserBookingsSummaryDto;
}

export class TicketLocationDto {
  @ApiProperty()
  id: number;
  @ApiProperty()
  name: string;
  @ApiProperty({ nullable: true, type: String })
  address: string | null;
}

export class TicketGuestDto {
  @ApiProperty()
  id: number;
  @ApiProperty({ nullable: true, type: String })
  fullName: string | null;
  @ApiProperty({ nullable: true, type: String })
  phoneNumber: string | null;
  @ApiProperty()
  email: string;
}

export class TicketOwnerDto {
  @ApiProperty({ nullable: true, type: String })
  fullName: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'null before contactOpensAt and after check-out',
  })
  phoneNumber: string | null;
}

export class BookingTicketResponseDto {
  @ApiProperty()
  bookingId: number;
  @ApiProperty()
  bookingCode: string;
  @ApiProperty()
  qrTicketToken: string;
  @ApiProperty({ enum: BookingStatus })
  status: BookingStatus;
  @ApiProperty({ enum: BookingType })
  bookingType: BookingType;
  @ApiProperty()
  startDate: Date;
  @ApiProperty()
  endDate: Date;
  @ApiProperty({ nullable: true, type: Date })
  startTime: Date | null;
  @ApiProperty({ nullable: true, type: Date })
  endTime: Date | null;
  @ApiProperty()
  roomNumber: number;
  @ApiProperty()
  totalAmount: number;
  @ApiProperty({ nullable: true, type: Number })
  depositAmount: number | null;
  @ApiProperty({ nullable: true, type: Date })
  checkedInAt: Date | null;
  @ApiProperty({ nullable: true, type: Date })
  checkedOutAt: Date | null;
  @ApiProperty({ type: () => TicketLocationDto })
  location: TicketLocationDto;
  @ApiProperty({ type: () => TicketGuestDto })
  guest: TicketGuestDto;
  @ApiProperty({ nullable: true, type: () => TicketOwnerDto })
  owner: TicketOwnerDto | null;
  @ApiProperty({ description: '72 hours before check-in' })
  contactOpensAt: Date;
}

export class CheckInBookingRequestDto {
  @ApiPropertyOptional({ description: 'Signed QR ticket token (STH1.*)' })
  @IsOptional()
  @IsString()
  qrToken?: string;

  @ApiPropertyOptional({ description: 'Manual booking code fallback' })
  @IsOptional()
  @IsString()
  bookingCode?: string;
}

export class CompleteBookingRequestDto {
  @ApiPropertyOptional({ description: 'Booking code to check out' })
  @IsOptional()
  @IsString()
  bookingCode?: string;

  @ApiPropertyOptional({ description: 'Booking ID to check out' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  bookingId?: number;
}

export class CheckInOutResponseDto {
  @ApiProperty()
  bookingId: number;
  @ApiProperty()
  bookingCode: string;
  @ApiProperty({ enum: BookingStatus })
  status: BookingStatus;
  @ApiProperty({ nullable: true, type: Date })
  checkedInAt: Date | null;
  @ApiProperty({ nullable: true, type: Date })
  checkedOutAt: Date | null;
  @ApiProperty()
  message: string;
}
