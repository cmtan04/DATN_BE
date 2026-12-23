import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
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
} from 'class-validator';
import { BookingStatus, NoShowState } from '@/assets/enum/payment.enum';
import { Trim } from '@/common/validators/validators';

export class AdminBookingsQueryDto {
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

  @ApiPropertyOptional({
    description: 'Booking code, guest email, guest name or owner name',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(255)
  search?: string;

  @ApiPropertyOptional({ enum: BookingStatus })
  @IsOptional()
  @Type(() => Number)
  @IsEnum(BookingStatus)
  status?: BookingStatus;

  @ApiPropertyOptional({ enum: NoShowState })
  @IsOptional()
  @IsEnum(NoShowState)
  noShowState?: NoShowState;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  locationId?: number;

  @ApiPropertyOptional({ enum: ['date', 'amount'], default: 'date' })
  @IsOptional()
  @IsIn(['date', 'amount'])
  sortBy?: 'date' | 'amount';

  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  sortOrder?: 'ASC' | 'DESC';
}

export class AdminCancelBookingDto {
  @ApiProperty({ description: 'Shown to the guest and the owner' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

export class ArrivalClaimDto {
  @ApiProperty({ description: 'What happened, for the administrator' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  note: string;
}

export class NoShowDecisionDto {
  @ApiProperty({ description: 'true: complete the stay; false: no-show' })
  @IsBoolean()
  guestStayed: boolean;

  @ApiProperty()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  note: string;
}
