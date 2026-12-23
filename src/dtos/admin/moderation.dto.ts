import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { RefundStatus } from '@/assets/enum/payment.enum';
import { OptionalNotNull, Trim } from '@/common/validators/validators';

export class AdminUpdateLocationStatusDto {
  @ApiProperty()
  @IsBoolean()
  isLocked: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  lockReason?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'When locking: cancel upcoming bookings and refund them in full',
  })
  @IsOptional()
  @IsBoolean()
  cancelBookings?: boolean;
}

export class AdminLocationTypeDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(15)
  code: string;

  @ApiProperty()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  typeUnit: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canHaveMultiRoom?: boolean;
}

export class AdminUpdateLocationTypeDto {
  @ApiPropertyOptional()
  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional()
  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(15)
  code?: string;

  @ApiPropertyOptional()
  @OptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  typeUnit?: string;

  @ApiPropertyOptional()
  @OptionalNotNull()
  @IsBoolean()
  canHaveMultiRoom?: boolean;

  @ApiPropertyOptional({
    description: 'false: no longer offered to other locations',
  })
  @OptionalNotNull()
  @IsBoolean()
  isActive?: boolean;
}

export class AdminReviewReportsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({ enum: ['PENDING', 'RESOLVED', 'DISMISSED'] })
  @IsOptional()
  @IsIn(['PENDING', 'RESOLVED', 'DISMISSED'])
  status?: 'PENDING' | 'RESOLVED' | 'DISMISSED';
}

export class AdminResolveReviewReportDto {
  @ApiProperty({ enum: ['RESOLVED', 'DISMISSED'] })
  @IsIn(['RESOLVED', 'DISMISSED'])
  status: 'RESOLVED' | 'DISMISSED';

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  resolvedNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  hideReview?: boolean;
}

export class AdminRefundsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({ enum: RefundStatus })
  @IsOptional()
  @IsEnum(RefundStatus)
  status?: RefundStatus;

  @ApiPropertyOptional({
    description:
      'Booking code, guest name or email, location, bank or account number',
  })
  @IsOptional()
  @Trim()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ['date', 'amount'],
    default: 'date',
    description: 'amount is the refund amount',
  })
  @IsOptional()
  @IsIn(['date', 'amount'])
  sortBy?: 'date' | 'amount';

  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  sortOrder?: 'ASC' | 'DESC';
}

export class RequestBankUpdateDto {
  @ApiProperty({ description: 'Shown to the guest' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

export class ReleaseManualRefundDto {
  @ApiProperty({
    enum: [true],
    description: 'Explicit statement that no money was sent',
  })
  @Equals(true, { message: 'Vui lòng xác nhận tiền chưa được chuyển' })
  notTransferred: true;
}

export class AdminUpdateRefundDto {
  @ApiProperty({ enum: ['COMPLETED', 'REJECTED'] })
  @IsIn(['COMPLETED', 'REJECTED'])
  status: 'COMPLETED' | 'REJECTED';

  @ApiPropertyOptional({ description: 'Required when status is COMPLETED' })
  @ValidateIf(({ status }: AdminUpdateRefundDto) => status === 'COMPLETED')
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  transferReference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  adminNote?: string;
}
