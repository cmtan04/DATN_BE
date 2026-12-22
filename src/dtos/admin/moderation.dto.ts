import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim } from '@/common/validators/validators';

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
  @MaxLength(50)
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
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  typeUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  canHaveMultiRoom?: boolean;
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

  @ApiPropertyOptional({
    enum: ['PENDING', 'COMPLETED', 'REJECTED', 'CANCELLED'],
  })
  @IsOptional()
  @IsIn(['PENDING', 'COMPLETED', 'REJECTED', 'CANCELLED'])
  status?: 'PENDING' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';
}

export class AdminUpdateRefundDto {
  @ApiProperty({ enum: ['COMPLETED', 'REJECTED'] })
  @IsIn(['COMPLETED', 'REJECTED'])
  status: 'COMPLETED' | 'REJECTED';

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  adminNote?: string;
}

export class AdminUpdateServiceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(255)
  description?: string;
}
