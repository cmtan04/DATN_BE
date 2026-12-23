import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { IsCalendarDay } from '@/common/validators/validators';
import { BookingStatus } from '@/assets/enum/payment.enum';
import { UserStatus } from '@/assets/enum/user.enum';

export class GetOwnerBookingsQueryDto {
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

  @ApiPropertyOptional({ enum: BookingStatus })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  status?: number;

  @ApiPropertyOptional({ enum: ['HOURLY', 'NIGHTLY'] })
  @IsOptional()
  @IsIn(['HOURLY', 'NIGHTLY'])
  bookingType?: 'HOURLY' | 'NIGHTLY';

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  locationId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsCalendarDay()
  fromDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsCalendarDay()
  toDate?: string;

  @ApiPropertyOptional({ enum: ['date', 'amount'], default: 'date' })
  @IsOptional()
  @IsIn(['date', 'amount'])
  sortBy?: 'date' | 'amount';

  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  sortOrder?: 'ASC' | 'DESC';
}

export class GetOwnerCustomersQueryDto {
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

  @ApiPropertyOptional({ description: 'Name, email or phone number' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: [UserStatus.ACTIVE, UserStatus.BLOCKED] })
  @IsOptional()
  @Type(() => Number)
  @IsIn([UserStatus.ACTIVE, UserStatus.BLOCKED])
  status?: UserStatus;

  @ApiPropertyOptional({ enum: ['date', 'amount'], default: 'date' })
  @IsOptional()
  @IsIn(['date', 'amount'])
  sortBy?: 'date' | 'amount';

  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  sortOrder?: 'ASC' | 'DESC';
}

export class GetOwnerCalendarQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  locationId?: number;

  @ApiPropertyOptional({ example: '2030-05-01' })
  @IsOptional()
  @IsCalendarDay()
  fromDate?: string;

  @ApiPropertyOptional({ example: '2030-05-31' })
  @IsOptional()
  @IsCalendarDay()
  toDate?: string;
}
